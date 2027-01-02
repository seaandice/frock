import {ViewPlugin} from '@codemirror/view'
import {t} from './i18n.js'
import {calloutItems,updateCallouts} from './calloutState.js'
import {id as markId} from './canvas.js'
import {isPointMark} from './calloutData.js'
import {applyMarkStyle} from './markStyle.js'
import {bounds,corner,opposite,dockPoint,nearestBorder,alignFrame} from './textFrames.js'
import {blue,paintMarks,svgElement} from './quickMarkSvg.js'
import './QuickMarks.css'

const point=e=>({x:e.clientX,y:e.clientY})
const stop=e=>{e.preventDefault();e.stopPropagation()}
const round=value=>Math.round(value*100)/100

// Use a ruler inside the editor. CSS zoom, the page origin and screen pixels
// can differ on WebKit. Endpoints follow nearby text, with free offsets for
// positions in margins, blank rows, and space below the last paragraph.
function geometry(svg){
  const {left,top,width}=svg.getBoundingClientRect()
  const scale=width/100||1
  return {scale,screen:({x,y})=>({x:left+x*scale,y:top+y*scale}),local:({x,y})=>({x:(x-left)/scale,y:(y-top)/scale})}
}
function base(view,pos,side){
  const r=view.coordsAtPos(pos,side)
  if(r)return {x:r.left,y:(r.top+r.bottom)/2}
  const block=view.lineBlockAt(pos)
  return {x:view.contentDOM.getBoundingClientRect().left,y:view.documentTop+block.top+block.height/2}
}
function atPosition(view,p,g,pos,side){
  const origin=base(view,pos,side)
  return {pos,side,dx:round((p.x-origin.x)/g.scale),dy:round((p.y-origin.y)/g.scale)}
}
function anchor(view,p,g){
  const pos=view.posAtCoords(p,false)
  const a=base(view,pos,-1),b=base(view,pos,1)
  const distance=pt=>Math.hypot(pt.x-p.x,pt.y-p.y)
  const side=distance(a)<distance(b)?-1:1
  const origin=side<0?a:b
  return {pos,side,dx:round((p.x-origin.x)/g.scale),dy:round((p.y-origin.y)/g.scale)}
}
function locate(view,endpoint,g){
  const {pos,side,dx,dy}=endpoint
  const p=g.local(base(view,pos,side))
  return {x:p.x+dx,y:p.y+dy}
}
function textRects(view,range){
  if(range.from>=range.to||range.from<view.viewport.from||range.to>view.viewport.to)return []
  const a=view.domAtPos(range.from),b=view.domAtPos(range.to)
  const dom=document.createRange()
  dom.setStart(a.node,a.offset)
  dom.setEnd(b.node,b.offset)
  return Array.from(dom.getClientRects()).filter(r=>r.width&&r.height&&r.height<view.defaultLineHeight*4)
}
function selectedBox(view,range,g){
  const rects=textRects(view,range)
  if(!rects.length)return null
  // Leave room around a whole paragraph, but never draw a frame edge
  // through the preceding or following character of an inline phrase.
  const before=view.state.sliceDoc(Math.max(range.from-1,0),range.from)
  const after=view.state.sliceDoc(range.to,Math.min(range.to+1,view.state.doc.length))
  const padLeft=before.trim()?0:5,padRight=after.trim()?0:5
  const box={left:Infinity,right:-Infinity,top:Infinity,bottom:-Infinity}
  for(const r of rects){
    const a=g.local({x:r.left,y:r.top}),b=g.local({x:r.right,y:r.bottom})
    box.left=Math.min(box.left,a.x-padLeft)
    box.right=Math.max(box.right,b.x+padRight)
    box.top=Math.min(box.top,a.y-3)
    box.bottom=Math.max(box.bottom,b.y+3)
  }
  return box
}
function previewRange(view,range,g){
  let d=''
  for(const rect of textRects(view,range)){
    const p=g.local({x:rect.left,y:rect.bottom})
    d+='M'+p.x+' '+(p.y+1)+'h'+rect.width/g.scale
  }
  return d
}

function frameBox(view,item,g){
  if(item.fitText){
    const fitted=selectedBox(view,{from:item.start.pos,to:item.end.pos},g)
    if(fitted)return fitted
  }
  return bounds(locate(view,item.start,g),locate(view,item.end,g))
}
function project(view,p,g,boxes){
  const box=p.dock&&boxes.get(p.dock.id)
  return box?{...dockPoint(box,p.dock),dock:p.dock}:locate(view,p,g)
}
function border(p,boxes,g,free){
  const dock=!free&&nearestBorder(p,boxes,g.scale)
  return dock?{...dockPoint(boxes.get(dock.id),dock),dock}:p
}
function encode(view,p,g){
  const endpoint=anchor(view,g.screen(p),g)
  if(p.dock)endpoint.dock=p.dock
  return endpoint
}
function frameItem(view,g,box,item,range){
  const p=g.screen(corner(box,'nw')),q=g.screen(corner(box,'se'))
  const frame={kind:'textFrame',id:item?.id||markId(),stroke:item?.stroke||blue}
  if(item?.dashed)frame.dashed=true
  if(range)return {...frame,fitText:true,start:atPosition(view,p,g,range.from,1),end:atPosition(view,q,g,range.to,-1)}
  return {...frame,start:anchor(view,p,g),end:anchor(view,q,g)}
}

class QuickMarks {
  constructor(view,controls){
    this.view=view
    this.controls=controls
    this.svg=svgElement('svg',{class:'frock-quick-lines','aria-hidden':'true'})
    view.dom.appendChild(this.svg)
    this.request={read:()=>this.measure(),write:result=>this.paint(result)}
    this.events=new AbortController()
    const listen=(host,type,handler)=>host.addEventListener(type,handler,{capture:true,signal:this.events.signal})
    listen(document,'frock-quick-mark',e=>this.begin(e))
    listen(window,'pointermove',e=>this.move(e))
    listen(window,'mousemove',e=>this.move(e))
    listen(window,'mousedown',e=>this.down(e))
    listen(window,'mouseup',e=>this.up(e))
    listen(window,'click',e=>{
      if(this.release&&e.clientX===this.release.x&&e.clientY===this.release.y)stop(e)
      this.release=null
    })
    listen(window,'dblclick',e=>{
      if(this.draft?.kind==='question'&&this.inside(e.target))stop(e)
    })
    listen(window,'pointercancel',()=>{if(this.draft)this.cancel()})
    listen(window,'keydown',e=>this.key(e))
    listen(window,'blur',e=>{if(e.target===window)this.cancel()})
    listen(window,'scroll',()=>{if(this.draft)this.refresh()})
    this.refresh()
  }
  get pane(){return this.view.dom.closest('.markdown-workspace')}
  get items(){return this.view.state.field(calloutItems)}
  get available(){
    return this.view.dom.isConnected&&!this.view.state.readOnly&&!this.view.composing&&
      this.controls.current&&!this.controls.current.busy()
  }
  refresh(){
    if(this.draft||this.svg.childElementCount||this.items.some(isPointMark))this.view.requestMeasure(this.request)
  }
  update(u){
    if((u.docChanged||u.state.readOnly)&&(this.draft||this.selected))this.cancel()
    if(u.geometryChanged||u.viewportChanged||u.selectionSet||u.docChanged||
       u.startState.field(calloutItems)!==this.items){
      if(this.selected&&u.startState.field(calloutItems)!==this.items){
        const item=this.items.find(i=>i.id===this.selected)
        if(!item)this.cancel()
        else if(this.toolsVisible)this.showTools(item)
      }
      this.refresh()
    }
  }
  docViewUpdate(){this.refresh()}
  destroy(){
    this.events.abort()
    this.closeHint()
    this.pane?.classList.remove('quick-mark-active')
    this.svg.remove()
  }
  closeHint(){
    clearTimeout(this.timer)
    this.hint?.remove()
    this.hint=null
  }
  message(text,action,temporary=false){
    this.closeHint()
    const hint=this.hint=document.createElement('div')
    hint.className='quick-mark-hint'
    hint.setAttribute('role','status')
    hint.textContent=text
    if(action){
      const button=document.createElement('button')
      button.type='button'
      button.textContent=action.label
      button.onmousedown=e=>e.preventDefault()
      button.onclick=action.run
      hint.appendChild(button)
    }
    this.pane.closest('.folder-document').appendChild(hint)
    if(temporary)this.timer=setTimeout(()=>this.closeHint(),2300)
  }
  hideTools(){
    if(this.toolsVisible)this.controls.current?.setTools(null)
    this.toolsVisible=false
  }
  cancel(){
    this.closeHint()
    this.hideTools()
    this.draft=this.selected=null
    this.pane?.classList.remove('quick-mark-active')
    this.refresh()
  }
  inside(target){
    return target&&this.pane?.contains(target)&&!target.closest('.ic-board,.ic-window,.cm-panel,dialog,.callout-pickbar,.inline-cell-input')
  }
  begin(e){
    if(e.defaultPrevented||!this.available||!['question','underline','textFrame'].includes(e.detail))return
    const {view}=this,mouse=e.pointer&&point(e.pointer)
    const hovered=mouse&&document.elementFromPoint(mouse.x,mouse.y)
    if(hovered?.closest('.ic-board,.ic-window,.board-surface')||
      hovered?.closest('.markdown-workspace')&&hovered.closest('.markdown-workspace')!==this.pane)return
    const selected=e.detail!=='question'&&view.hasFocus&&!view.state.selection.main.empty
    if(!selected&&!this.inside(hovered)&&!(view.hasFocus&&!hovered))return
    e.preventDefault()
    this.start(e.detail,e.pointer,selected?view.state.selection.main:null)
  }
  start(kind,pointer,range){
    const {view}=this
    if(!this.available)return
    const repeat=this.draft?.kind===kind
    this.cancel()
    if(repeat)return
    if(range){
      if(view.state.selection.ranges.length!==1)return this.message(t('请选择一段连续文字。','Select a single passage.'),null,true)
      if(kind==='textFrame')this.surround(range)
      else this.underline(range)
      return
    }
    const mouse=this.mouse=pointer&&point(pointer)
    this.draft={kind}
    // Focusing the other split may reveal Markdown delimiters. Settle that
    // layout before anchoring a free frame or connector, not on release.
    if(!view.hasFocus)view.focus()
    if(!this.draft)return
    this.pane.classList.add('quick-mark-active')
    this.message(kind==='question'?t('问题连线 · 点击起点','Question line · Click the start point'):
      kind==='textFrame'?t('文字框 · 拖动框选文字，按住 ⌥ 暂停对齐','Drag to draw a frame · Hold ⌥ to disable snapping'):
      t('批注下划线 · 拖过要标记的文字','Drag across the text to underline'),
      {label:t('取消 Esc','Cancel Esc'),run:()=>this.cancel()})
    if(kind==='textFrame'&&mouse)this.pin()
    this.refresh()
  }
  // Keep the exact pointer coordinate while the hint and editor settle. For a
  // scroll across paragraphs retain the text anchor, even if it's offscreen.
  pin(origin=this.mouse){
    const d=this.draft,p=this.pane
    d.origin=origin
    d.start=anchor(this.view,d.origin,geometry(this.svg))
    d.top=p.scrollTop
    d.left=p.scrollLeft
  }
  pinned(d){
    return d.origin&&this.pane.scrollTop===d.top&&this.pane.scrollLeft===d.left
  }
  surround(range){
    const view=this.view,g=geometry(this.svg)
    const box=selectedBox(view,range,g)
    if(!box||!view.state.sliceDoc(range.from,range.to).trim()){
      this.message(t('请选择可见的正文，或取消选区后拖动加框。','Select visible text or clear the selection and draw a frame.'),null,true)
      return
    }
    const item=frameItem(view,g,box,null,range)
    updateCallouts(view,[...this.items,item])
    this.select(item,false)
  }
  underline(range){
    const error=this.controls.current.underline(range)
    if(error)this.message(error,null,true)
    else this.view.focus()
  }
  showTools(item){
    this.toolsVisible=true
    this.controls.current?.setTools({
      item,
      onChange:patch=>{
        if(!this.available||this.draft||this.selected!==item.id)return
        const current=this.items.find(i=>i.id===item.id)
        const next=applyMarkStyle(current,patch)
        if(next!==current)updateCallouts(this.view,this.items.map(i=>i===current?next:i))
      },
      onRemove:()=>this.remove(),
      onClose:()=>{this.cancel();this.view.focus()}
    })
  }
  select(item,show=true){
    this.cancel()
    this.selected=item.id
    this.view.focus()
    if(show)this.showTools(item)
    else this.message(t('点击边框改样式，拖动四角缩放','Click an edge for styles or drag a corner to resize'),{
      label:t('删除文字框','Delete frame'),run:()=>this.remove()
    })
    this.refresh()
  }
  remove(){
    if(!this.selected||!this.available)return
    const id=this.selected
    this.cancel()
    const g=geometry(this.svg)
    const frame=this.items.find(i=>i.id===id&&i.kind==='textFrame')
    const box=frame&&frameBox(this.view,frame,g)
    // A removed frame leaves its arrows in place, even if it has moved.
    const detach=p=>p.dock?.id===id?encode(this.view,dockPoint(box,p.dock),g):p
    const items=this.items.filter(i=>i.id!==id)
    updateCallouts(this.view,!box?items:items.map(i=>i.kind==='question'?
      {...i,start:detach(i.start),end:detach(i.end)}:i))
    this.view.focus()
  }
  key(e){
    if(e.isComposing||(!this.draft&&!this.selected)||e.target.closest?.('.mark-toolbar'))return
    if(e.key==='Escape'){stop(e);this.cancel();return}
    if(this.selected&&!this.draft&&!e.metaKey&&!e.ctrlKey&&['Backspace','Delete'].includes(e.key)){
      stop(e);this.remove();return
    }
    if(!['Meta','Control','Shift','Alt'].includes(e.key)&&!e.metaKey&&!e.ctrlKey)this.cancel()
  }
  down(e){
    this.release=null
    this.mouse=point(e)
    if(this.hint?.contains(e.target))return
    if(this.toolsVisible&&e.target.closest('.mark-toolbar')?.parentElement===this.pane?.closest('.folder-document'))return
    if(!this.available||e.button!==0||e.ctrlKey||!this.inside(e.target)){
      if(this.draft||this.selected)this.cancel()
      return
    }
    if(!this.draft){
      const el=e.target.closest('[data-question],[data-text-frame]')
      if(!el||!this.svg.contains(el)){
        if(this.selected)this.cancel()
        return
      }
      stop(e)
      const id=el.dataset.question||el.dataset.textFrame
      const item=this.items.find(i=>i.id===id)
      if(!item)return
      const end=e.target.dataset.endpoint
      if(item.kind==='textFrame'){
        this.hideTools()
        const grip=e.target.dataset.grip
        if(this.selected!==id)this.select(item,false)
        const g=geometry(this.svg),box=frameBox(this.view,item,g)
        this.draft={kind:item.kind,item,grip,box,pressed:true,origin:this.mouse,free:e.altKey}
      }else if(end&&this.selected===id){
        this.hideTools()
        this.draft={kind:item.kind,item,end,pressed:true,origin:this.mouse,free:e.altKey}
      }else this.select(item)
      return
    }
    stop(e)
    const d=this.draft
    if(d.pressed)return
    d.pressed=true
    d.free=e.altKey
    if(d.kind==='question'){
      // Each click owns its snap decision. Moving or holding Option at the
      // other end must never move the point already chosen.
      const g=geometry(this.svg),boxes=this.boxes(g)
      if(!d.start){
        this.pin()
        if(!d.free)d.dock=nearestBorder(g.local(this.mouse),boxes,g.scale)
        this.message(t('问题连线 · 点击终点','Question line · Click the end point'),
          {label:t('取消 Esc','Cancel Esc'),run:()=>this.cancel()})
      }else d.finish=border(g.local(this.mouse),boxes,g,d.free)
    }else if(d.kind==='underline')d.from=this.textPosition()
    else if(d.kind==='textFrame'&&d.start)d.pressPoint=this.mouse
    else if(!d.start)this.pin()
    this.refresh()
  }
  // A click confirms the frame preview that starts at the shortcut. An
  // actual drag takes its starting corner from the left-button press.
  trackDrag(e){
    const d=this.draft
    this.mouse=point(e)
    d.free=e.altKey
    if(d.pressPoint&&Math.hypot(d.pressPoint.x-e.clientX,d.pressPoint.y-e.clientY)>=3){
      this.pin(d.pressPoint)
      d.pressPoint=null
    }
  }
  move(e){
    if(!this.draft)return
    this.trackDrag(e)
    this.refresh()
  }
  textPosition(){
    const {x,y}=this.mouse
    return this.view.posAtCoords({x,y:y-3*geometry(this.svg).scale},false)
  }
  boxes(g,skip){
    const result=new Map()
    for(const item of this.items){
      if(item.kind==='textFrame'&&item!==skip)result.set(item.id,frameBox(this.view,item,g))
    }
    return result
  }
  origin(d,g){
    return this.pinned(d)?g.local(d.origin):locate(this.view,d.start,g)
  }
  draftFrame(d,g,boxes){
    const cursor=g.local(this.mouse)
    const moving=d.item&&!d.grip?d.box:null
    const targets=d.free?null:boxes
    if(d.item){
      const origin=d.grip?corner(d.box,opposite[d.grip]):g.local(d.origin)
      return alignFrame(origin,cursor,moving,targets,g.scale)
    }
    const origin=this.origin(d,g)
    // Snap both corners on creation. A resize leaves the far corner fixed.
    const first=alignFrame(cursor,origin,null,targets,g.scale)
    const start={...origin}
    for(const guide of first.guides)start[guide.axis]=guide.at
    const result=alignFrame(start,cursor,null,targets,g.scale)
    result.guides.push(...first.guides)
    return result
  }
  draftArrow(d,g,boxes){
    const current=d.finish||border(g.local(this.mouse),boxes,g,d.free)
    const fixed=p=>project(this.view,p,g,boxes)
    if(d.end==='start')return {start:current,end:fixed(d.item.end)}
    if(d.end==='end')return {start:fixed(d.item.start),end:current}
    const start=d.dock&&boxes.has(d.dock.id)?
      {...dockPoint(boxes.get(d.dock.id),d.dock),dock:d.dock}:this.origin(d,g)
    return {start,end:current}
  }
  up(e){
    const d=this.draft
    if(!d?.pressed||e.button!==0)return
    stop(e)
    this.trackDrag(e)
    const target=document.elementFromPoint(e.clientX,e.clientY)
    this.release=this.mouse
    if(!this.available||!this.inside(target))return this.cancel()
    const creatingArrow=d.kind==='question'&&!d.item
    if(creatingArrow){
      d.pressed=false
      if(!d.finish)return this.refresh()
    }else this.cancel()
    if(d.kind==='underline'){
      this.underline({from:d.from,to:this.textPosition()})
      return
    }
    if(d.item&&Math.hypot(d.origin.x-e.clientX,d.origin.y-e.clientY)<3){
      this.select(d.item)
      return
    }
    const g=geometry(this.svg),boxes=this.boxes(g,d.item)
    let item
    if(d.kind==='textFrame'){
      const {box}=this.draftFrame(d,g,boxes)
      if(Math.min(box.right-box.left,box.bottom-box.top)*g.scale<8){
        if(d.item)this.select(d.item)
        return
      }
      item=frameItem(this.view,g,box,d.item)
    }else{
      const {start,end}=this.draftArrow(d,g,boxes)
      if(Math.hypot(end.x-start.x,end.y-start.y)*g.scale<3){
        if(creatingArrow){d.finish=null;this.refresh()}
        return
      }
      if(creatingArrow)this.cancel()
      if(d.item)item={...d.item,[d.end]:encode(this.view,d.end==='start'?start:end,g)}
      else item={kind:'question',id:markId(),stroke:blue,
        start:!start.dock&&!this.pinned(d)?d.start:encode(this.view,start,g),end:encode(this.view,end,g)}
    }
    updateCallouts(this.view,d.item?this.items.map(i=>i===d.item?item:i):[...this.items,item])
    if(d.item||item.kind==='textFrame')this.select(item,!!d.item)
    else this.view.focus()
  }
  measure(){
    const {draft,view,svg,mouse}=this
    if(!svg.isConnected||!draft&&!this.items.some(isPointMark))return null
    const g=geometry(svg),boxes=this.boxes(g,draft?.item)
    const scene={frames:[],arrows:[],guides:[],scale:g.scale}
    for(const item of this.items){
      if(item.kind==='textFrame'&&item!==draft?.item)scene.frames.push({item,box:boxes.get(item.id)})
    }
    if(draft?.kind==='textFrame'&&(draft.start||draft.item)){
      const {box,guides}=this.draftFrame(draft,g,boxes)
      if(draft.item)boxes.set(draft.item.id,box)
      if(box.right-box.left>0&&box.bottom-box.top>0){
        scene.frames.push({item:draft.item,box,draft:true})
        scene.guides=guides
      }
    }
    for(const item of this.items){
      if(item.kind==='question'&&item!==draft?.item){
        scene.arrows.push({item,start:project(view,item.start,g,boxes),end:project(view,item.end,g,boxes)})
      }
    }
    if(draft?.kind==='question'&&mouse){
      if(draft.start||draft.item){
        scene.arrows.push({...this.draftArrow(draft,g,boxes),item:draft.item,draft:true})
      }else if(!draft.free&&boxes.size){
        const hover=border(g.local(mouse),boxes,g,false)
        if(hover.dock)scene.hoverDock=hover
      }
    }
    if(draft?.from!=null&&mouse){
      const to=this.textPosition(),from=draft.from
      if(from!==to)scene.preview=previewRange(view,{from:Math.min(from,to),to:Math.max(from,to)},g)
    }
    return scene
  }
  paint(scene){paintMarks(this.svg,scene,this.selected)}
}

export const quickMarks=controls=>ViewPlugin.define(view=>new QuickMarks(view,controls))
