import {cardFenceInput} from './cardFence'
import {t,useLanguage} from './i18n.js'
import {hint,titleWithKey,useShortcuts} from './shortcuts'
import {useVisibleCards} from './useVisibleCards'
import {settings,useSettings} from './studioPreferences'
import BoardFinder from './BoardFinder'
import {memo,useEffect,useLayoutEffect,useMemo,useReducer,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import {arrowHead,colorOf,edgePath,id,markdownLinks} from './canvas'
import {layoutEdges} from './edgeLayout'
import CanvasQuickMarks from './CanvasQuickMarks'
import {canvasExtents,canvasMarks} from './canvasMarks'
import {markdownHeading} from './cardTitles'
import {align} from './align'
import {attachCanvas} from './inlineSession'
import {recall,remember} from './readingPosition'
import {BlockMarkdown} from './MarkdownCard'
import {FormulaText} from './Formula'
import {enclosedNodes,fitNodes,localPointer,moveNodes,zoomAt} from './inlineViewport'
import {copySelection,freeCardPosition} from './boardGeometry'
import ActionMenu from './ActionMenu'
import Icon from './Icons'
import './InlineCanvas.css'
import LogicBoard from './LogicBoard'
import DiagramAI from './DiagramAI'
import {drawingNodes,isDrawing} from './ai/diagramPlan'
import {useCanvasHistory} from './useCanvasHistory'
import {logicMode} from './logicModel'
import {CardOverview, OverviewPeek} from './CardOverview'
import {readingView, overviewWire} from './boardOverview'

function Tool({name,label,action,disabled,active,children,hint}) {
  return <button type="button" title={hint||label} aria-label={label} disabled={disabled} aria-pressed={active}
    onClick={action}>{name && <Icon name={name} size={16}/>}{children}</button>
}

function RemoveEmbed({session,removeEmbed}){
  const [waiting,setWaiting]=useState(false)
  const blocked=session?.dirty&&session.error
  async function remove(e){
    e.stopPropagation()
    if(e.detail>1||waiting||blocked)return
    if(session?.dirty){
      setWaiting(true)
      const saved=await session.flush()
      setWaiting(false)
      if(!saved||session.dirty)return
    }
    removeEmbed()
  }
  return <button type="button" className="ic-remove-embed" aria-label={t("移除此处画布引用", "Remove from this note")}
    title={blocked?t("请先保存画布或另存副本", "Save the canvas or save a copy first"):t("从笔记中移除此处引用，保留画布文件。可撤销。", "Remove this reference from the note and keep the canvas file. You can undo this.")}
    disabled={waiting||!!blocked} onClick={remove}><Icon name="trash" size={16}/></button>
}

export default function InlineCanvas({path,load,open,openDocument,desktop,removeEmbed,onExit}) {
  useLanguage()
  const [session,setSession]=useState(null)
  const [error,setError]=useState('')
  const [,update]=useReducer(n=>n+1,0)
  useEffect(()=>{
    let disposed=false,s
    load(path).then(data=>{
      if (disposed) return
      s=attachCanvas(data,desktop,path,update)
      setSession(s)
    }).catch(e=>{if(!disposed)setError(e.message)})
    return ()=>{
      disposed=true
      if (!s) return
      s.listeners.delete(update)
      if (s.dirty && !s.error) s.flush()
      else s.notify()
    }
  },[path,desktop,load])
  return session ? <Board key={session.file.path} s={session} open={()=>open(path)} openDocument={openDocument}
    removeEmbed={removeEmbed} onExit={onExit}/> : <div className="ic-status">{error || t("正在加载画布…", "Loading canvas…")}
      {error&&removeEmbed&&<RemoveEmbed removeEmbed={removeEmbed}/>}
    </div>
}

const CardContent=memo(function CardContent({node}){
  const text=node.type==='group'?node.moyuNote?.text:node.text||node.file||node.url
  return <>
    {node.type==='group'?<b><FormulaText text={node.label||t("分组", "Group")}/></b>:node.moyuTitle&&
      (node.type!=='text'||node.moyuTitle!==markdownHeading(node))&&<b><FormulaText text={node.moyuTitle}/></b>}
    {text&&typeof text==='string'?<BlockMarkdown text={text}/>:node.type==='text'&&<span>{t("双击编辑", "Double-click to edit")}</span>}
  </>
})

function sizeOf(stage){
  const bar=stage.querySelector('.ic-tools,.logic-footer')
  return {w:stage.clientWidth,h:Math.max(60,stage.clientHeight-bar.offsetHeight-14)}
}
function clampHeight(h){return Math.max(230,Math.min(1200,Math.round(h)))}

// A moving pointer only redraws this temporary line, not the entire board.
function PendingEdge({stage,nodes,edges,source,view,arrowSize}) {
  const [point,setPoint]=useState(null)
  useEffect(()=>{
    const el=stage.current
    const clear=()=>setPoint(null)
    function track(e){
      if(e.buttons||e.target.closest('.ic-tools'))return clear()
      const target=e.target.closest('[data-card]')?.dataset.card
      if(target===source.id)return clear()
      setPoint({...localPointer(el,e.clientX,e.clientY),target})
    }
    el.addEventListener('pointermove',track)
    el.addEventListener('pointerleave',clear)
    return ()=>{
      el.removeEventListener('pointermove',track)
      el.removeEventListener('pointerleave',clear)
    }
  },[stage,source.id])
  // Use the final routing and port assignment once per target, not per pixel.
  const target=point?.target
  const snapped=useMemo(()=>{
    if(!target)return null
    const draft={id:'',fromNode:source.id,toNode:target}
    return layoutEdges(nodes,[...edges,draft]).get(draft.id)
  },[nodes,edges,source.id,target])
  if(!point)return null
  const cursor={x:(point.x-view.x)/view.k,y:(point.y-view.y)/view.k,width:0,height:0}
  const path=snapped||edgePath(source,cursor,{})
  return <g className="ic-preview">
    <path className="ic-wire" d={path.d} fill="none" stroke="currentColor" strokeDasharray={snapped?undefined:'5 5'}/>
    <path d={arrowHead(path.end,arrowSize)} fill="currentColor"/>
  </g>
}

function Board({s,open,openDocument,removeEmbed,onExit}) {
  useShortcuts()
  const prefs=useSettings()
  const key='inline:'+s.file.path
  const stage=useRef(null),drag=useRef(null),editStart=useRef(false),dialog=useRef(null)
  const [view,setView]=useState(()=>recall(key).view||{x:0,y:0,k:1})
  const [height,setHeight]=useState(()=>recall(key).height||390)
  const [expanded,expand]=useState(false)
  const [selection,select]=useState(null)
  const [menu,setMenu]=useState(null)
  const [editing,edit]=useState(null)
  const [editingEdge,editEdge]=useState(null)
  const [linking,link]=useState(false)
  const [hand,hold]=useState(false)
  const [panMode,setPanMode]=useState(false)
  const panning=panMode||hand
  const [preview,setPreview]=useState(null)
  const size=useRef(recall(key).size),heightDrag=useRef(null)
  const [placeholder,setPlaceholder]=useState(0)
  const logic=s.doc.moyuDiagram==='logic'
  const {nodes,edges}=preview?.doc||s.doc
  const byId=useMemo(()=>new Map(nodes.map(n=>[n.id,n])),[nodes])
  const routes=useMemo(()=>logic?null:layoutEdges(nodes,edges),[nodes,edges,logic])
  const selected=byId.get(selection?.node)
  const docs=selected&&openDocument?markdownLinks(selected):[]
  const activeEdge=selection?.edge&&edges.find(e=>e.id===selection.edge)
  const source=linking&&selected
  const drawnCards=useVisibleCards(nodes,stage,view,[editing,selected?.id],expanded)
  const traced=useMemo(()=>new Set(edges.filter(e=>e===activeEdge||e.fromNode===selected?.id||
    e.toNode===selected?.id).map(e=>e.id)),[edges,selected,activeEdge])
  const {x,y,k}=view
  const overview=k<prefs.overview/100
  const spacing=18*k*Math.pow(2,-Math.floor(Math.log2(k)))
  const {arrowSize,wireWidth}=overviewWire(k)

  function focus(){
    const el=stage.current
    const target=el.querySelector(':scope > .logic-editor')||el
    target.focus({preventScroll:true})
  }
  function toggleSize(){
    if(!expanded)setPlaceholder(stage.current.closest('.ic-board').offsetHeight)
    setMenu(null)
    hold(false)
    expand(v=>!v)
  }
  // Escape clipping and inherited Markdown zoom in the expanded window.
  // The spacer keeps the underlying paragraph at its previous scroll position.
  useLayoutEffect(()=>{
    if(!expanded){
      if(placeholder)focus()
      return
    }
    const el=dialog.current
    el.showModal()
    focus()
    return ()=>el.close()
  },[expanded,placeholder])

  function fit(node,group=canvasExtents(s.doc)){
    const {w,h}=sizeOf(stage.current)
    const fitted=fitNodes(node?[node]:group,w,h,node?2:1.25)
    setView(node?readingView(fitted,node,w,h):fitted)
    focus()
  }
  useLayoutEffect(()=>{
    const el=stage.current
    function resize(){
      const {w,h}=sizeOf(el)
      if(!w||!el.clientHeight)return
      const old=size.current
      if(old&&old.w===w&&old.h===h)return
      size.current={w,h}
      if(old)setView(v=>{
        const content=canvasExtents(s.doc)
        const fitted=fitNodes(content,old.w,old.h)
        if(Math.abs(fitted.k-v.k)<.001&&Math.abs(fitted.x-v.x)<1&&Math.abs(fitted.y-v.y)<1)
          return fitNodes(content,w,h)
        return {...v,x:v.x+(w-old.w)/2,y:v.y+(h-old.h)/2}
      })
      else if(!recall(key).view)setView(fitNodes(canvasExtents(s.doc),w,h))
    }
    resize()
    const observer=new ResizeObserver(resize)
    observer.observe(el)
    observer.observe(el.querySelector('.ic-tools,.logic-footer'))
    return ()=>observer.disconnect()
  },[expanded,key,s])
  useEffect(()=>{
    if(!expanded&&size.current)remember(key,{view,height,size:size.current})
  },[key,view,height,expanded])

  function zoom(scale) {
    const {w,h}=sizeOf(stage.current)
    setView(v=>zoomAt(v,scale,w/2,h/2))
    focus()
  }
  useEffect(()=>{
    const el=stage.current
    let pinching=false,last=1
    function wheel(e) {
      if(e.target.closest('.finder-panel'))return
      const magnify=e.ctrlKey||e.metaKey||settings().wheel==='zoom'&&!e.shiftKey&&(expanded||el.matches(':focus-within'))
      if(!magnify&&(e.target.closest('textarea')||(!expanded&&!el.closest('.ic-board').matches(':focus-within'))))return
      const caption=e.target.closest('.ic-card.chosen .block-caption')
      if(!magnify&&!e.shiftKey&&!drag.current&&caption&&Math.abs(e.deltaY)>Math.abs(e.deltaX)&&
        caption.scrollHeight>caption.clientHeight+1){
        e.stopPropagation()
        return
      }
      e.preventDefault()
      e.stopPropagation()
      if(drag.current||pinching)return
      const point=localPointer(el,e.clientX,e.clientY)
      const unit=e.deltaMode===1?16:e.deltaMode===2?el.clientHeight:1
      if(magnify){
        const factor=Math.exp(-Math.max(-150,Math.min(150,e.deltaY*unit))*settings().speed*.008)
        setView(v=>zoomAt(v,factor,point.x,point.y))
      }else{
        const horizontal=e.shiftKey&&!e.deltaX
        const dx=(horizontal?e.deltaY:e.deltaX)*unit*point.scaleX
        const dy=horizontal?0:e.deltaY*unit*point.scaleY
        setView(v=>({...v,x:v.x-dx,y:v.y-dy}))
      }
    }
    function pinch(e) {
      e.preventDefault()
      e.stopPropagation()
      if(e.type!=='gesturechange'){
        pinching=e.type==='gesturestart'
        last=1
        return
      }
      if(!(e.scale>0)||drag.current)return
      const factor=e.scale/last
      last=e.scale
      const p=localPointer(el,e.clientX,e.clientY)
      const at=p.x>=0&&p.y>=0&&p.x<=el.clientWidth&&p.y<=el.clientHeight?p:{x:el.clientWidth/2,y:el.clientHeight/2}
      setView(v=>zoomAt(v,factor,at.x,at.y))
    }
    const events={wheel,gesturestart:pinch,gesturechange:pinch,gestureend:pinch}
    for(const [type,listener] of Object.entries(events))el.addEventListener(type,listener,{passive:false})
    return ()=>{for(const [type,listener] of Object.entries(events))el.removeEventListener(type,listener)}
  },[expanded])

  function choosePan(enabled){
    link(false)
    setPanMode(enabled)
    focus()
  }
  function startEdit(n,reveal=true) {
    if(n.type!=='text'&&n.type!=='group'){
      if(overview)fit(n)
      return
    }
    if(reveal){
      const {w,h}=sizeOf(stage.current)
      if(overview||k<.78||n.x*k+x<0||n.y*k+y<0||(n.x+n.width)*k+x>w||(n.y+n.height)*k+y>h)
        setView(readingView(fitNodes([n],w,h,1.15),n,w,h))
    }
    setPanMode(false)
    link(false)
    editStart.current=false
    edit(n.id)
    select({node:n.id})
  }
  function startLabel(edgeId){
    choosePan(false)
    editStart.current=false
    select({edge:edgeId})
    editEdge(edgeId)
  }
  function patchEdge(patch,typing=false){
    if(!activeEdge)return
    const doc=s.doc
    const edges=doc.edges.map(e=>e.id===activeEdge.id?{...e,...patch}:e)
    s.change({...doc,edges},!typing||!editStart.current,typing)
    editStart.current=typing
    if(!typing)focus()
  }
  function toggleDashed(){
    patchEdge({moyuDashed:activeEdge.moyuDashed?undefined:true})
  }
  function toggleLink(){
    setPanMode(false)
    focus()
    link(!source)
  }
  // Save the point in board units while the menu is open. The document and
  // the embedded viewport can be zoomed independently.
  function worldPoint(e){
    const p=localPointer(stage.current,e.clientX,e.clientY)
    return {x:(p.x-x)/k,y:(p.y-y)/k}
  }
  function add(point) {
    const {w,h}=sizeOf(stage.current)
    const cx=point?.x??(w/2-x)/k,cy=point?.y??(h/2-y)/k
    const n={id:id(),type:'text',text:'',width:224,height:134,x:Math.round(cx-112),y:Math.round(cy-67)}
    if(selected&&selected.type==='text'&&!point){
      n.x=selected.x+selected.width+36
      n.y=selected.y
    }
    if(!point)Object.assign(n,freeCardPosition(s.doc.nodes,n))
    // Keep a new card legible even after fitting a very large board.
    const scale=Math.min(Math.max(k,.85),(w-20)/n.width,(h-20)/n.height)
    if(scale!==k||x+n.x*k<8||y+n.y*k<8||x+(n.x+n.width)*k>w-8||y+(n.y+n.height)*k>h-8){
      setView(fitNodes([n],w,h,Math.max(.85,scale)))
    }
    s.change({...s.doc,nodes:[...s.doc.nodes,n]})
    startEdit(n,false)
  }
  function duplicate(){
    if(!selected)return
    const result=copySelection(s.doc,[selected.id],Math.max(20,Math.round(30/k)))
    if(!result.selected)return
    s.change(result.doc)
    select({node:result.selected.id})
    choosePan(false)
  }
  function remove(){
    if(!selected&&!activeEdge)return
    const doc=s.doc
    s.change(selected?{...doc,nodes:doc.nodes.filter(n=>n.id!==selected.id),edges:doc.edges.filter(e=>e.fromNode!==selected.id&&e.toNode!==selected.id)}
      :{...doc,edges:doc.edges.filter(e=>e.id!==activeEdge.id)})
    select(null);link(false);focus()
  }
  useCanvasHistory(stage,history)
  function history(back) {
    const list=back?s.past:s.future
    if(!list.length)return
    const opposite=back?s.future:s.past
    const refit=isDrawing(back?s.doc:list.at(-1))
    opposite.push(s.doc)
    s.change(list.pop(),false)
    if(refit)fit(null,drawingNodes(s.doc))
    select(null);link(false);edit(null);editEdge(null);focus()
  }
  function openMenu(e){
    e.stopPropagation()
    if(e.target.closest('textarea,input'))return
    e.preventDefault()
    if(drag.current?.active||e.target.closest('button,.ic-tools,.ic-label'))return
    drag.current=null
    const node=e.target.closest('[data-card]')?.dataset.card
    const edge=e.target.closest('[data-edge]')?.dataset.edge
    link(false)
    hold(false)
    focus()
    select(node?{node}:edge?{edge}:null)
    setMenu({point:{x:e.clientX,y:e.clientY,host:e.target.closest('dialog[open]')},world:worldPoint(e)})
  }
  const menuItems=!menu?[]:selected?[
      {label:selected.type==='group'?t("编辑分组文字", "Edit group text"):t("编辑卡片", "Edit card"),icon:'pen',hint:hint('editLabel'),
        disabled:!['text','group'].includes(selected.type),run:()=>startEdit(selected)},
      {label:t("创建副本", "Duplicate"),icon:'copy',run:duplicate},
      {label:t("从此卡片连线", "Connect from card"),icon:'link',disabled:nodes.length<2,run:toggleLink},
      {label:t("聚焦卡片", "Focus card"),icon:'locate',hint:hint('focusCard'),run:()=>fit(selected)},
      null,
      {label:selected.type==='group'?t("删除分组框", "Delete group"):t("删除卡片", "Delete card"),icon:'trash',hint:hint('remove')||hint('removeAlt'),danger:true,run:remove},
    ]:activeEdge?[
      {label:t("编辑连线标签", "Edit connection label"),icon:'pen',hint:hint('editLabel'),run:()=>startLabel(activeEdge.id)},
      {label:activeEdge.moyuDashed?t("设为实线", "Make solid"):t("设为虚线", "Make dashed"),icon:activeEdge.moyuDashed?'strokeSolid':'strokeDashed',run:toggleDashed},
      null,
      {label:t("删除连线", "Delete connection"),icon:'trash',hint:hint('remove')||hint('removeAlt'),danger:true,run:remove},
    ]:[
      {label:t("在此新建卡片", "New card here"),icon:'cardPlus',run:()=>add(menu.world)},
      {label:t("适应画布", "Fit canvas"),icon:'fit',hint:hint('focusCard'),run:()=>fit()},
      null,
      {label:t("撤销", "Undo"),icon:'undo',hint:hint('undo'),disabled:!s.past.length,run:()=>history(true)},
      {label:t("重做", "Redo"),icon:'redo',hint:hint('redo'),disabled:!s.future.length,run:()=>history(false)},
    ]
  function begin(e) {
    if((e.button!==0&&e.button!==1)||(e.button===0&&e.ctrlKey)||e.target.closest('textarea,button,.ic-tools,.ic-label')||drag.current)return
    e.preventDefault()
    focus()
    const panOnly=panning||e.button===1
    const n=panOnly?null:byId.get(e.target.closest('[data-card]')?.dataset.card)
    if(!panOnly){
      link(false)
      if(source&&n&&source.id!==n.id){
        s.change({...s.doc,edges:[...s.doc.edges,{id:id(),fromNode:source.id,toNode:n.id}]})
        select({node:n.id})
        return
      }
      const edge=e.target.closest('[data-edge]')?.dataset.edge
      select(n?{node:n.id}:edge?{edge}:null)
      if(edge)return
    }
    const kind=e.target.closest('.ic-corner')&&n?'resize':n?'move':'pan'
    const groupChildren=kind==='move'?enclosedNodes(n,s.doc.nodes):[]
    const point=localPointer(stage.current,e.clientX,e.clientY)
    drag.current={kind,node:n,groupChildren,view,doc:s.doc,point,pointer:e.pointerId,resize:kind==='resize'?[1,1]:null}
  }
  function move(e) {
    const d=drag.current
    if(!d||d.pointer!==e.pointerId)return
    const point=localPointer(stage.current,e.clientX,e.clientY)
    const dx=point.x-d.point.x,dy=point.y-d.point.y
    if(!d.active&&Math.hypot(dx,dy)<3)return
    if(!d.active){
      d.active=true
      stage.current.setPointerCapture(e.pointerId)
    }
    if(d.kind==='pan')return setView({...d.view,x:d.view.x+dx,y:d.view.y+dy})
    const a=align({...d,x:Math.round(dx/d.view.k),y:Math.round(dy/d.view.k)},d.doc.nodes,e.altKey||!prefs.snap)
    const n=d.node
    if(d.resize){
      const width=Math.max(Math.min(120,n.width),n.width+a.x)
      const height=Math.max(Math.min(80,n.height),n.height+a.y)
      d.next={...d.doc,nodes:d.doc.nodes.map(item=>item===n?{...item,width,height}:item)}
    }else d.next=moveNodes(d.doc,n,d.groupChildren,a.x,a.y)
    setPreview({doc:d.next,guides:a.guides})
  }
  function finish(e) {
    const d=drag.current
    if(!d||d.pointer!==e.pointerId)return
    drag.current=null
    setPreview(null)
    if(d.next&&d.next!==s.doc&&d.doc===s.doc&&e.type==='pointerup')s.change(d.next)
  }
  function keys(e) {
    if(menu)return
    e.stopPropagation()
    if(e.nativeEvent.isComposing||e.keyCode===229)return
    const mod=e.metaKey||e.ctrlKey
    if(mod&&e.key==='s'){e.preventDefault();s.flush();return}
    if(e.target.matches('textarea,input')){
      if(e.key==='Escape'||((mod||e.target.tagName==='INPUT')&&e.key==='Enter')){e.preventDefault();focus()}
      return
    }
    if(e.target.tagName==='BUTTON'&&e.key!=='Escape')return
    const step=e.shiftKey?10:1
    const direction={ArrowLeft:[-step,0],ArrowRight:[step,0],ArrowUp:[0,-step],ArrowDown:[0,step]}[e.key]
    if(onExit&&e.target===stage.current&&!expanded&&!selected&&!activeEdge&&!drag.current&&!e.shiftKey&&!e.altKey&&
      ((!mod&&direction?.[1])||(mod&&e.key==='Enter'))&&onExit(e.key==='ArrowUp'?-1:1,e)!==false){
      e.preventDefault()
      return
    }
    if(e.key==='Escape'){
      if(drag.current){drag.current=null;setPreview(null)}
      else if(source)link(false)
      else if(panMode)choosePan(false)
      else if(expanded)toggleSize()
      else{select(null);stage.current.blur()}
    }else if(drag.current)return
    else if(e.key===' ')hold(true)
    else if(e.key==='Delete'||e.key==='Backspace')remove()
    else if(mod&&e.key.toLowerCase()==='z')history(!e.shiftKey)
    else if(mod&&['+','='].includes(e.key))zoom(1.25)
    else if(mod&&e.key==='-')zoom(.8)
    else if(mod&&e.key==='0')zoom(1/k)
    else if(!mod&&!e.altKey&&e.key.toLowerCase()==='v')choosePan(false)
    else if(!mod&&!e.altKey&&e.key.toLowerCase()==='h')choosePan(true)
    else if(!mod&&!e.altKey&&e.key.toLowerCase()==='f')fit(selected)
    else if(e.key==='Enter'&&activeEdge)startLabel(activeEdge.id)
    else if(e.key==='Enter'&&selected)startEdit(selected)
    else if(direction&&selected&&!mod&&!e.altKey){
      s.change(moveNodes(s.doc,selected,enclosedNodes(selected,s.doc.nodes),...direction),!e.repeat,true)
    }else return
    e.preventDefault()
  }
  const diagramTitle=s.file.path.split('/').pop().replace(/(?:\.logic)?\.canvas$/i,'')
  function addDrawing(next,expected){
    if(s.doc!==expected||s.error||s.copy||drag.current)return false
    edit(null)
    editEdge(null)
    select(null)
    choosePan(false)
    setMenu(null)
    s.change(next)
    fit(null,drawingNodes(next))
    return true
  }
  const board=<section data-simple={prefs.simpleTools} className={expanded?'ic-board is-expanded':'ic-board'} aria-label={logic?t("内嵌逻辑图", "Embedded diagram"):t("内嵌无限画布", "Embedded canvas")}
    onKeyDown={logic?undefined:keys} onKeyUp={e=>{if(e.key===' ')hold(false)}} onBlur={()=>hold(false)}>
    <div className="ic-head">
      <Icon name={logic?(logicMode(s.doc)==='free'?'routeCurve':'logicGate'):'board'} size={16}/><strong title={s.file.path}>{diagramTitle}</strong>
      <small>{logic?(logicMode(s.doc)==='free'?t("自由画布 · ", "Freeform · "):t("电路图 · ", "Circuit · ")):t("白板 · ", "Board · ")}{nodes.length} {logic?t("个节点", nodes.length===1?"node":"nodes"):t("张卡片", nodes.length===1?"card":"cards")}{edges.length>0&&' · '+edges.length+t(" 条连线", edges.length===1?" connection":" connections")}</small>
      {!s.error&&<span role="status"><Icon name={s.dirty?'refresh':'check'} size={13}/>{s.dirty?t("保存中", "Saving"):t("已保存", "Saved")}</span>}
      <BoardFinder nodes={nodes} edges={edges} stage={stage} viewKey={key} view={view} restore={setView} inline
        visit={n=>{select({node:n.id});fit(n)}}/>
      {(!prefs.simpleTools||s.past.length>0||s.future.length>0)&&<>
        <Tool name="undo" label={t("撤销", "Undo")} hint={titleWithKey(t("撤销", "Undo"),'undo')} disabled={!s.past.length} action={()=>history(true)}/>
        <Tool name="redo" label={t("重做", "Redo")} hint={titleWithKey(t("重做", "Redo"),'redo')} disabled={!s.future.length} action={()=>history(false)}/>
      </>}
      <i/>
      <Tool name={expanded?'restore':'expand'} label={expanded?t("收回画布", "Collapse canvas"):t("展开画布", "Expand canvas")} action={toggleSize}/>
      <Tool name="external" label={logic?t("打开独立逻辑图", "Open standalone diagram"):t("打开完整白板", "Open full board")} action={async()=>{if(await s.flush()){if(expanded)toggleSize();open()}}}/>
      {!expanded&&removeEmbed&&<RemoveEmbed session={s} removeEmbed={removeEmbed}/>}
    </div>
    {s.error&&<div className="ic-status">{s.error}
      {!s.copy&&<><button type="button" onClick={()=>s.flush()}>{t("重试", "Retry")}</button><button type="button" onClick={()=>s.flush(true)}>{t("另存副本", "Save a copy")}</button></>}
    </div>}
    <div ref={stage} className="ic-stage" data-pattern={prefs.boardPattern} data-pan={panning} data-link={!!source} tabIndex={0} aria-label={t("画布编辑区", "Canvas editor")}
      style={{height,backgroundPosition:(x%spacing)+'px '+(y%spacing)+'px',backgroundSize:spacing+'px '+spacing+'px',
        '--ic-wire':wireWidth+'px','--ic-hit':Math.max(6,Math.min(32,14/k))+'px'}}
      onContextMenu={openMenu} onPointerDown={logic?undefined:begin} onPointerMove={move} onPointerUp={finish} onPointerCancel={finish}
      onPointerLeave={()=>{if(!drag.current?.active)drag.current=null}} onLostPointerCapture={finish}
      onDoubleClick={e=>{
        if(panning||e.target.closest('.ic-tools,button,textarea,.ic-label,.ic-corner'))return
        const edge=e.target.closest('[data-edge]')?.dataset.edge
        if(edge)return startLabel(edge)
        const n=byId.get(e.target.closest('[data-card]')?.dataset.card)
        if(n)startEdit(n)
        else add(worldPoint(e))
      }}>
      {logic?<LogicBoard inline doc={s.doc} view={view} setView={setView} history={history}
        change={next=>s.change(next)} selection={selection} select={select}/>:<>
      {!nodes.length&&!canvasMarks(s.doc).length&&<div className="ic-empty">
        <div><Icon name="board" size={23}/></div><b>{t("双击空白处新建卡片", "Double-click empty space to create a card")}</b>
        <span>{t("拖动空白处平移，双指捏合或 ⌘ 滚动缩放", "Drag empty space to pan. Pinch or ⌘-scroll to zoom.")}</span>
      </div>}
      <div className="ic-world" data-overview={overview} style={{'--zoom':k,transform:'translate('+x+'px,'+y+'px) scale('+k+')'}}>
        <svg className="ic-lines" width="1" height="1" strokeLinecap="round" strokeLinejoin="round"
          data-tracing={!!traced.size} aria-label={t("卡片连线", "Card connections")}>
          {edges.map(e=>{
            const g=routes.get(e.id)
            if(!g)return null
            return <g key={e.id} data-traced={traced.has(e.id)} style={{'--ic-line':colorOf(e.color)}}>
              <path className="ic-gap" d={g.d} fill="none"/>
              <path className="ic-wire" d={g.d} fill="none" stroke="currentColor" strokeDasharray={e.moyuDashed?'6 4':undefined}/>
              {e.toEnd!=='none'&&<path d={arrowHead(g.end,arrowSize)} fill="currentColor"/>}
              {e.fromEnd==='arrow'&&<path d={arrowHead(g.start,arrowSize)} fill="currentColor"/>}
              <path d={g.d} data-edge={e.id} fill="none" stroke="transparent"
                style={panning?{pointerEvents:'stroke',cursor:'inherit'}:undefined}>
                {e.label&&<title>{e.label}</title>}
              </path>
            </g>
          })}
          {edges.map(e=>{
            if(overview&&!traced.has(e.id))return null
            const label=routes.get(e.id)?.label
            return label&&<text key={e.id} data-edge={e.id} x={label.x} y={label.y} data-traced={traced.has(e.id)}
              style={panning?{pointerEvents:'all',cursor:'inherit'}:undefined}
              fill="currentColor" textAnchor="middle" dominantBaseline="central">
              <title>{e.label}</title>{label.text}
            </text>
          })}
          {source&&!panning&&<PendingEdge stage={stage} nodes={nodes} edges={edges} source={source} view={view} arrowSize={arrowSize}/>}
        </svg>
        {drawnCards.map(n=>{
          const compact=overview&&n.type!=='group'&&editing!==n.id
          return <div key={n.id} data-overview={compact||undefined} data-card={n.id} data-kind={n.type} className={'ic-card'+(selected===n?' chosen':'')}
            data-linked={activeEdge?.fromNode===n.id||activeEdge?.toNode===n.id} data-colored={!!colorOf(n.color)}
            data-compact={n.height<=126}
            style={{left:n.x,top:n.y,width:n.width,height:n.height,'--ic-tone':colorOf(n.color)||'var(--card-tone)'}}>
            {compact?<CardOverview node={n} scale={k}/>:editing===n.id?<textarea autoFocus title={titleWithKey(t("结束编辑", "Finish editing"),'finishCard')} aria-label={n.type==='group'?t("分组框文字", "Group text"):t("画布卡片内容", "Card content")}
              value={n.type==='group'?n.moyuNote?.text||'':n.text} placeholder={t("输入文字或 Markdown…", "Enter text or Markdown…")}
              onBlur={()=>{edit(null);if(s.dirty)s.flush()}}
              onKeyDown={prefs.autoFence?cardFenceInput:undefined}
              onPaste={prefs.autoFence?cardFenceInput:undefined}
              onChange={e=>{
                const text=e.target.value
                const patch=n.type==='group'?{moyuNote:{x:12,y:30,...n.moyuNote,text}}:{text}
                s.change({...s.doc,nodes:s.doc.nodes.map(item=>item.id===n.id?{...item,...patch}:item)},!editStart.current,true)
                editStart.current=true
              }}/> : <CardContent node={n}/>}
            {selected===n&&<i className="ic-corner"/>}
          </div>
        })}
      </div>
      <CanvasQuickMarks stage={stage} doc={s.doc} view={view} onChange={next=>s.change(next)}
        passive={!!(panning||linking||editing)} blocked={!!(editingEdge||menu||preview||s.error)}
        onActivate={()=>{select(null);choosePan(false)}}/>
      {overview&&!panning&&!source&&!preview&&!menu&&
        <OverviewPeek key={String(expanded)} stage={stage} byId={byId} view={view}/>}
      {preview?.guides?.map(({axis,line})=><i key={axis} className={'snap-guide '+axis} style={{[axis==='x'?'left':'top']:view[axis]+line*k}}/>)}
      {source&&<div className="ic-tip"><Icon name="link" size={15}/>{t("点击另一张卡片连线 · Esc 取消", "Click another card to connect · Esc to cancel")}</div>}
      {activeEdge&&editingEdge===activeEdge.id&&<div className="ic-label"
        onPointerDown={e=>{if(e.target.closest('button'))e.preventDefault()}}>
        <Icon name="link" size={16}/>
        <input autoFocus aria-label={t("连线标签", "Connection label")} placeholder={t("输入连线标签", "Enter a label")} value={activeEdge.label||''}
          onChange={e=>patchEdge({label:e.target.value},true)}
          onBlur={()=>{editEdge(null);if(s.dirty)s.flush()}}/>
        <Tool name="check" label={t("完成编辑", "Done")} action={focus}/>
      </div>}
      <div className="ic-tools" role="group" aria-label={t("画布工具", "Canvas tools")}>
        <div className="ic-actions">
          <Tool name="pointer" label={t("选择", "Select")} hint={titleWithKey(t("选择", "Select"),'pointer')} active={!panning&&!source} action={()=>choosePan(false)}/>
          <Tool name="hand" label={t("平移", "Pan")} hint={titleWithKey(t("平移", "Pan"),'pan')+(hint('holdPan')?t("，按住", ", hold ")+hint('holdPan')+t("临时平移", " to pan"):'')} active={panning} action={()=>choosePan(true)}/>
          <i/>
          <Tool name="cardPlus" label={t("添加文字卡片", "Add text card")} action={()=>add()}/>
          {(!prefs.simpleTools||selected||activeEdge)&&<>
            {activeEdge?<><Tool name="pen" label={t("编辑连线标签", "Edit connection label")} hint={titleWithKey(t("编辑连线标签", "Edit connection label"),'editLabel')+t(" · 双击连线", " · Double-click")} action={()=>startLabel(activeEdge.id)}/>
              <Tool name="strokeDashed" label={t("虚线", "Dashed")} active={!!activeEdge.moyuDashed} action={toggleDashed}/></>:<>
              <Tool name="link" label={t("选中卡片后连线", "Connect selected card")} active={!!source} disabled={!selected} action={toggleLink}/>
              <Tool name="locate" label={t("聚焦所选卡片", "Focus selected card")} hint={titleWithKey(t("聚焦所选卡片", "Focus selected card"),'focusCard')} disabled={!selected} action={()=>fit(selected)}/>
            </>}
            {docs.length===1&&<Tool name="external" label={t("打开关联章节", "Open linked section")} hint={docs[0].path}
              action={async()=>{
                if(await s.flush()){
                  if(expanded)toggleSize()
                  openDocument(docs[0].path)
                }
              }}>{t("读章节", "Read section")}</Tool>}
            <Tool name="trash" label={t("删除选中项", "Delete selection")} hint={titleWithKey(t("删除选中项", "Delete selection"),hint('remove')?'remove':'removeAlt')} disabled={!selected&&!activeEdge} action={remove}/>
          </>}
        </div>
        <div className="ic-zoom">
          <Tool name="minus" label={t("缩小", "Zoom out")} hint={titleWithKey(t("缩小", "Zoom out"),'zoomOut')} disabled={k<=.02} action={()=>zoom(.8)}/>
          <Tool label={t("恢复 100%", "Reset to 100%")} hint={titleWithKey(t("恢复 100%", "Reset to 100%"),'zoomReset')} action={()=>zoom(1/k)}>{Math.round(k*100)}%</Tool>
          <Tool name="plus" label={t("放大", "Zoom in")} hint={titleWithKey(t("放大", "Zoom in"),'zoomIn')} disabled={k>=5} action={()=>zoom(1.25)}/>
          <i/>
          <Tool name="fit" label={t("适应画布", "Fit canvas")} hint={selected?undefined:titleWithKey(t("适应画布", "Fit canvas"),'focusCard')} action={()=>fit()}/>
        </div>
      </div>
      </>}
      <DiagramAI title={diagramTitle} doc={s.doc} disabled={!!s.error} onApply={addDrawing}/>
    </div>
    <div className="ic-grip" title={t("拖动调整画布高度，双击恢复默认", "Drag to resize the canvas. Double-click to reset.")} onDoubleClick={()=>setHeight(390)}
      onPointerDown={e=>{
        if(e.button!==0)return
        e.preventDefault()
        heightDrag.current={height,y:e.clientY,scale:localPointer(stage.current,e.clientX,e.clientY).scaleY}
        e.currentTarget.setPointerCapture(e.pointerId)
      }}
      onPointerMove={e=>{
        const d=heightDrag.current
        if(d&&e.currentTarget.hasPointerCapture(e.pointerId))setHeight(clampHeight(d.height+(e.clientY-d.y)*d.scale))
      }} onLostPointerCapture={()=>{heightDrag.current=null}}/>
    {menu&&<ActionMenu point={menu.point} label={t("画布操作", "Canvas actions")} items={menuItems} close={()=>setMenu(null)}/>}
  </section>
  return expanded?<><div aria-hidden="true" style={{height:placeholder}}/>{createPortal(
    <dialog ref={dialog} className="inline-canvas-host ic-window" aria-label={logic?t("展开的逻辑图", "Expanded diagram"):t("展开的无限画布", "Expanded canvas")}
      onCancel={e=>{e.preventDefault();if(menu)setMenu(null);else toggleSize()}}>{board}</dialog>,document.body
  )}</>:board
}
