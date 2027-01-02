import {t as loc,subscribeLanguage} from './i18n.js'
import {createRoot} from 'react-dom/client'
import {StateField} from '@codemirror/state'
import {syntaxTree} from '@codemirror/language'
import {EditorView,WidgetType,Decoration,ViewPlugin,keymap} from '@codemirror/view'
import {liveMath} from './liveMath'
import {addCodeControl,refreshCodeFolds} from './LiveCodeFold'
import {blocks,proseSpans} from './mogeText'
import MogeTable from './MogeTable'
import InlineCanvas from './InlineCanvas'
import MermaidDiagram from './MermaidDiagram'
import {diagramSource} from './mermaidSource'
import Render,{SourceButton} from './NoteContents'
import {showPicture} from './showPicture'
import {afterFence,closeOpenFence,canvasReference,removeCanvasEmbed,removeLiveTable,tableMarker,toggleTask} from './liveCommands'
import {exitEmbed,exitTable,writeBelowCode} from './codeExit'
import {titleWithKey} from './shortcuts'
import {requestWorkspace} from './workspaceBridge'

class PageBlock extends WidgetType {
  constructor(kind,raw,start,end,ctx,id,readOnly){
    super()
    Object.assign(this,{kind,raw,start,end,ctx,id,readOnly})
  }
  eq(b){return b.kind===this.kind&&b.raw===this.raw&&b.start===this.start&&b.end===this.end&&b.id===this.id&&b.readOnly===this.readOnly}
  get estimatedHeight(){return this.kind==='canvas'?435:136}
  toDOM(view){
    const el=document.createElement('div')
    el.className='live-widget '+(this.kind==='canvas'?'inline-canvas-host':'')
    el.contentEditable='false'
    el.reactRoot=createRoot(el)
    el.measure=new ResizeObserver(()=>view.requestMeasure())
    el.measure.observe(el)
    this.updateDOM(el,view)
    return el
  }
  updateDOM(el,view){
    if(!el.reactRoot||el.kind&&el.kind!==this.kind)return false
    el.kind=this.kind
    el.dataset.start=this.start
    el.dataset.end=this.end
    const {desktop,owner,images}=this.ctx.current
    const raw=this.raw,from=this.start
    if(this.kind==='mermaid'){
      el.reactRoot.render(<MermaidDiagram key={this.id} source={raw} index={this.id} fileKey={this.ctx.current.fileKey}/>)
      return true
    }
    const source=<SourceButton onClick={()=>{
      if(!el.isConnected)return
      this.ctx.current.showSource()
      requestAnimationFrame(()=>{
        if(!view.dom.isConnected)return
        view.dispatch({selection:{anchor:from},scrollIntoView:true})
        view.focus()
      })
    }}/>
    if(this.kind==='canvas'){
      el.loadBoard??=path=>requestWorkspace(desktop,'workspaceCanvasPreview',{path})
      const removeEmbed=()=>{
        if(!el.isConnected||this.ctx.current.readOnly||+el.dataset.start!==from||+el.dataset.end!==this.end)return
        removeCanvasEmbed(view,from,this.end,raw)
      }
      el.reactRoot.render(<InlineCanvas key={raw} path={raw} desktop={desktop} load={el.loadBoard}
        onExit={direction=>el.isConnected&&exitEmbed(view,+el.dataset.start,+el.dataset.end,direction)}
        removeEmbed={this.readOnly?undefined:removeEmbed}
        open={path=>this.ctx.current.openCanvas(path)} openDocument={path=>this.ctx.current.openChild(path)}/>)
    }else{
      const block=blocks(raw)[0]
      if(!block?.rows){el.reactRoot.render(<pre>{raw}</pre>);return true}
      block.id=this.id
      const replace=(value,path)=>{
        const to=from+raw.length
        if(!el.isConnected||view.state.readOnly||view.state.sliceDoc(from,to)!==raw)
          throw new Error(loc('表格已发生变化，请重新打开单元格。','The table has changed. Reopen the cell.'))
        view.dispatch({changes:{from,to,insert:value},userEvent:'input.table'})
        if(path)this.ctx.current.openChild(path,true)
      }
      const remove=()=>el.isConnected&&!this.ctx.current.readOnly&&+el.dataset.start===from&&+el.dataset.end===this.end&&
        removeLiveTable(view,from,this.end,raw,this.id)
      el.reactRoot.render(<>{source}<MogeTable remove={remove} owner={owner} desktop={desktop} images={images} block={block} replace={replace}
        onExit={direction=>el.isConnected&&exitTable(view,+el.dataset.start,+el.dataset.end,direction)}
        openChild={path=>this.ctx.current.openChild(path)} readOnly={view.state.readOnly}
        render={value=><Render raw={value} images={images} openLink={this.ctx.current.openLink}/>}/></>)
    }
    return true
  }
  destroy(el){
    el.measure?.disconnect()
    queueMicrotask(()=>el.reactRoot?.unmount())
  }
  ignoreEvent(){return true}
}

class Inline extends WidgetType {
  constructor(type,value,pos,ctx){super();Object.assign(this,{type,value,pos,ctx})}
  eq(b){return b.type===this.type&&b.value===this.value&&b.pos===this.pos}
  toDOM(view){
    const {type,value,pos}=this
    const el=document.createElement(type==='image'?'img':type==='task'?'input':'span')
    if(type==='task'){
      el.type='checkbox'
      el.checked=/x/i.test(value)
      const update=()=>el.setAttribute('aria-label',el.checked?loc('标记未完成','Mark as incomplete'):loc('标记完成','Mark as complete'))
      update()
      el.release=subscribeLanguage(update)
      el.onclick=()=>toggleTask(view,pos)
    }else if(type==='image'){
      const spec=proseSpans(value).find(s=>s.kind==='image')
      el.className='note-picture'
      el.draggable=false
      el.dataset.imageStart=pos
      el.dataset.imageEnd=pos+value.length
      if(spec)el.release=showPicture(el,this.ctx.current.images,spec.src,spec.alt,spec.title,()=>view.requestMeasure())
      el.onmousedown=e=>{e.preventDefault();view.dispatch({selection:{anchor:pos+1}});view.focus()}
    }else{
      el.textContent=type==='bullet'?'•':value
      el.className='live-'+type
      el.onmousedown=e=>{e.preventDefault();view.dispatch({selection:{anchor:pos}});view.focus()}
    }
    return el
  }
  destroy(el){el.release?.()}
}

// Block replacements live in the state so the height map is stable before viewport calculation.
function blockField(ctx){
  function build(state){
    const ranges=[],extras=[],seen=new Map()
    let diagramIndex=0
    const tree=syntaxTree(state)
    tree.iterate({enter({name,from,to,node}){
      if(name==='Document')return
      if(['Blockquote','BulletList','OrderedList','ListItem'].includes(name))return
      if(name==='FencedCode'||name==='CodeBlock'){
        if(node.parent?.name==='Document'&&ctx.current.desktop&&state.sliceDoc(from,from+9)==='```canvas'){
          const path=canvasReference(state.sliceDoc(from,to))
          if(path){
            const widget=new PageBlock('canvas',path,from,to,ctx,undefined,state.readOnly)
            ranges.push(Decoration.replace({block:true,widget}).range(from,to))
            return false
          }
        }
        addCodeControl(state,node,ctx.current.fileKey,seen,ranges,extras)
        const source=diagramSource(state,node)
        if(source!==null){
          const widget=new PageBlock('mermaid',source,from,to,ctx,diagramIndex++,state.readOnly)
          extras.push(Decoration.widget({block:true,side:1,widget}).range(to))
        }
      }else if(name==='Table'&&node.parent?.name==='Document'){
        const widget=new PageBlock('table',state.sliceDoc(from,to),from,to,ctx,tableMarker(state,node)?.id,state.readOnly)
        ranges.push(Decoration.replace({block:true,widget}).range(from,to))
      }
      return false
    }})
    return {blocks:Decoration.set(ranges,true),extras:Decoration.set(extras,true)}
  }
  return StateField.define({
    create:build,
    update(prev,tr){
      return tr.effects.some(e=>e.is(refreshCodeFolds))||tr.docChanged||tr.startState.readOnly!==tr.state.readOnly||syntaxTree(tr.startState)!==syntaxTree(tr.state)?build(tr.state):prev
    },
    provide:field=>{
      // Expose the raw source for search hits and selections inside a rendered block.
      const visible=state=>{
        const set=state.field(field).blocks
        if(!set.size)return set
        const reveal=new Set()
        for(const {from,to} of state.selection.ranges){
          set.between(from,from,(l,r)=>{if(l<from&&from<r)reveal.add(l)})
          if(to!==from)set.between(to,to,(l,r)=>{if(l<to&&to<r)reveal.add(l)})
        }
        return reveal.size?set.update({filter:l=>!reveal.has(l)}):set
      }
      // Previews follow the closing fence without replacing any selectable text.
      return [EditorView.decorations.from(field,value=>value.extras),
        EditorView.decorations.compute([field,'selection'],visible),EditorView.atomicRanges.of(v=>visible(v.state))]
    }
  })
}

class WriteBelow extends WidgetType {
  constructor(end){super();this.end=end}
  eq(other){return other.end===this.end}
  toDOM(view){
    const button=document.createElement('button')
    button.type='button'
    button.className='live-write-below'
    const update=()=>{
      const label=loc('在下方写正文','Write below')
      button.textContent=label+' ↵'
      button.setAttribute('aria-label',label)
      button.title=titleWithKey(label,'exitCode')
    }
    button.release=subscribeLanguage(update)
    window.addEventListener('frock-shortcuts-updated',update)
    button.refreshTitle=update
    update()
    button.onmousedown=e=>e.preventDefault()
    button.onclick=()=>{
      if(!button.isConnected||view.composing||view.state.readOnly)return
      if(this.end===view.state.doc.length)writeBelowCode(view)
      else afterFence(view,this.end)
    }
    return button
  }
  ignoreEvent(){return true}
  destroy(button){
    button.release()
    window.removeEventListener('frock-shortcuts-updated',button.refreshTitle)
  }
}

class CloseFence extends WidgetType {
  constructor(from,at){super();this.from=from;this.at=at}
  eq(other){return other.from===this.from&&other.at===this.at}
  toDOM(view){
    const button=document.createElement('button')
    button.type='button'
    button.className='live-close-fence'
    const update=()=>{
      button.textContent=loc('在此结束代码','End code here')
      button.title=loc('缺少结束标记，点击在本行下方补齐。后面的文字会保留。','Missing closing fence. Insert it below this line and keep the following text.')
    }
    button.release=subscribeLanguage(update)
    update()
    button.onmousedown=e=>e.preventDefault()
    button.onclick=()=>{if(button.isConnected)closeOpenFence(view,this.from,this.at)}
    return button
  }
  ignoreEvent(){return true}
  destroy(button){button.release?.()}
}

const heading=/^(?:ATX|Setext)Heading([1-6])$/
function visibleMarks(view,ctx,field){
  const {state}=view,{doc}=state,{from:a,to:b}=state.selection.main
  const ranges=[],pictures=[],hidden=new Set(),protectedLines=new Set(),protectedSpans=[]
  const current=doc.lineAt(state.selection.main.head)
  const active=(from,to)=>view.hasFocus&&a<=to&&b>=from
  function mark(from,to,kind,attrs={}){
    if(to>from)ranges.push(Decoration.mark({class:'ink-'+kind,attributes:attrs}).range(from,to))
  }
  function line(pos,kind){
    ranges.push(Decoration.line({class:'ink-'+kind}).range(doc.lineAt(pos).from))
  }
  function hide(from,to,widget){
    if(to<=from||hidden.has(from)||doc.lineAt(from).number!==doc.lineAt(to).number)return
    hidden.add(from)
    const range=Decoration.replace({widget}).range(from,to)
    ranges.push(range)
    if(widget?.type==='image')pictures.push(range)
  }
  const {from,to}=view.viewport
  const min=doc.lineAt(from).number,max=doc.lineAt(to).number
  const protect=(start,end)=>{
    for(let i=Math.max(doc.lineAt(start).number,min);i<=Math.min(doc.lineAt(end).number,max);i++)protectedLines.add(i)
  }
  const formulas=state.field(liveMath).spans.filter(s=>s.from<to&&s.to>from)
  for(const s of formulas)protectedSpans.push([s.from,s.to])
  if(view.hasFocus)line(current.from,'current')
  const widgets=new Set()
  state.field(field).blocks.between(from,to,(l,r,decoration)=>{
    if(decoration.widget?.folded&&state.selection.ranges.some(s=>(l<s.from&&s.from<r)||(l<s.to&&s.to<r)))return
    widgets.add(l);protect(l,r)
  })
  syntaxTree(state).iterate({from,to,enter({name,from:l,to:r,node}){
    if(name==='Document')return
    if(widgets.has(l)||formulas.some(s=>l>=s.from&&r<=s.to))return false
    if(name==='FencedCode'||name==='CodeBlock'){
      protect(l,r)
      const first=doc.lineAt(l).number
      let last=doc.lineAt(r).number
      // Avoid painting the whole rest of the note as a single code panel
      // when an older file ends with an unpaired fence. Keep its text intact.
      if(name==='FencedCode'&&r===doc.length&&node.getChildren('CodeMark').length===1){
        const row=view.hasFocus&&a===b&&a>=l?current:doc.line(first)
        if(!state.readOnly&&row.number>=min&&row.number<=max)
          ranges.push(Decoration.widget({widget:new CloseFence(l,row.to),side:1}).range(row.to))
        last=first
      }
      for(let i=Math.max(min,first);i<=Math.min(max,last);i++){
        line(doc.line(i).from,'code'+(i===first?' ink-code-top':'')+(i===last?' ink-code-bottom':''))
      }
      if(name==='FencedCode'){
        const marks=node.getChildren('CodeMark')
        if(!state.readOnly&&marks.length===2&&last>=min&&last<=max)
          ranges.push(Decoration.widget({widget:new WriteBelow(r),side:1}).range(r))
        for(const token of marks){
          const row=doc.lineAt(token.from)
          if(active(row.from,row.to))mark(token.from,token.to,'marker')
          else hide(token.from,token.to,new Inline('fence',row.number===first?'〈/〉':'∙∙∙',token.from,ctx))
        }
        const info=node.getChild('CodeInfo')
        if(info)mark(info.from,info.to,'language')
      }
      return false
    }
    if(name==='HTMLBlock'||name==='HTMLTag'||name==='CommentBlock'){
      protect(l,r)
      if(!active(l,r)&&/^<!--\s*moge:table=[a-f0-9]{32}\s*-->$/.test(doc.sliceString(l,r))){
        hide(l,r);line(l,'metadata')
      }else mark(l,r,'marker')
      return false
    }
    const level=heading.exec(name)
    if(level)line(l,'h'+level[1])
    if(name==='HeaderMark'){
      const row=doc.lineAt(l)
      if(active(row.from,row.to))mark(l,r,'marker')
      else hide(l,r+Number(r<row.to&&doc.sliceString(r,r+1)===' '))
    }
    if(name==='QuoteMark'){
      line(l,'quote')
      if(!active(doc.lineAt(l).from,doc.lineAt(l).to))hide(l,r)
      else mark(l,r,'marker')
    }
    if(name==='HorizontalRule'&&!active(l,r))line(l,'rule')
    if(name==='ListMark'){
      const row=doc.lineAt(l)
      if(active(row.from,row.to)||r-l>1)mark(l,r,'list')
      else if(/^\s*\[[ xX]\]/.test(doc.sliceString(r,row.to)))hide(l,r)
      else hide(l,r,new Inline('bullet','',l,ctx))
    }
    if(name==='TaskMarker'){
      if(!active(l,r))hide(l,r,new Inline('task',doc.sliceString(l,r),l,ctx))
      else mark(l,r,'marker')
    }
    if(name==='Image'){
      protectedSpans.push([l,r])
      // The caret ends immediately after a paste. Reveal the Markdown only
      // when it is actually inside the image, not alongside its boundary.
      if(ctx.current.images&&!(view.hasFocus&&a<r&&b>l))hide(l,r,new Inline('image',doc.sliceString(l,r),l,ctx))
      return false
    }
    if(name==='InlineCode'||name==='Link'){
      protectedSpans.push([l,r])
      if(name==='InlineCode')mark(l,r,'inline')
      else{
        const url=node.getChild('URL'),end=node.getChildren('LinkMark')[1]
        if(url&&end){
          mark(l+1,end.from,'link',{'data-target':doc.sliceString(url.from,url.to)})
          if(!active(l,r)){hide(l,l+1);hide(end.from,r)}
          else mark(end.from,r,'marker')
          return false
        }
      }
    }
    const kind={StrongEmphasis:'bold',Emphasis:'italic',Strikethrough:'strike'}[name]
    if(kind)mark(l,r,kind)
    if(['EmphasisMark','StrikethroughMark','CodeMark'].includes(name)){
      const parent=node.parent
      if(!active(parent.from,parent.to))hide(l,r)
      else mark(l,r,'marker')
    }
  }})
  // Only inspect visible prose. Literal examples in code, URLs and HTML are left intact.
  for(let i=min;i<=max;i++){
    if(protectedLines.has(i))continue
    const row=doc.line(i)
    if(row.length>30000)continue
    const pattern=/(?<![\\=])==([^=\n]+)==(?![=])|(?<=\p{Script=Han})\*\*([^*\n]+\p{P})\*\*(?=\p{Script=Han})/gu
    for(const m of row.text.matchAll(pattern)){
      const l=row.from+m.index,r=l+m[0].length
      if(protectedSpans.some(([p,q])=>p<r&&q>l))continue
      mark(l+2,r-2,m[1]?'highlight':'bold')
      if(!active(l,r)){hide(l,l+2);hide(r-2,r)}
    }
  }
  return {all:Decoration.set(ranges,true),pictures:Decoration.set(pictures,true)}
}
export function liveDecorations(ctx){
  const field=blockField(ctx)
  // Select an adjacent atomic widget first. A nonempty selection still deletes in one keystroke.
  function protect(view,backwards){
    const {state}=view,{head,empty}=state.selection.main
    if(!empty||state.readOnly||view.composing)return false
    let range=null
    for(const widgets of [state.field(field).blocks,state.field(liveMath).atomic])
      widgets.between(Math.max(0,head-1),Math.min(state.doc.length,head+1),(l,r)=>{
        if(backwards?r===head:l===head)range={anchor:l,head:r}
      })
    if(!range)return false
    view.dispatch({selection:range,scrollIntoView:true})
    return true
  }
  const guard=keymap.of([{key:'Backspace',run:v=>protect(v,true)},{key:'Delete',run:v=>protect(v,false)}])
  return [field,liveMath,guard,ViewPlugin.fromClass(class{
    constructor(view){this.decorations=visibleMarks(view,ctx,field)}
    update(u){
      if(u.selectionSet)this.docViewUpdate(u.view)
      if(u.startState.field(field,false)!==u.state.field(field,false)||u.selectionSet||u.docChanged||u.viewportChanged||u.focusChanged||syntaxTree(u.startState)!==syntaxTree(u.state))
        this.decorations=visibleMarks(u.view,ctx,field)
    }
    docViewUpdate(view){
      const {ranges}=view.state.selection
      for(const block of view.contentDOM.querySelectorAll('.live-widget[data-start]'))
        block.classList.toggle('live-selected',ranges.some(({from,to})=>from<=+block.dataset.start&&to>=+block.dataset.end))
    }
  },{
    decorations:p=>p.decorations.all,
    // Arrow keys and Backspace should cross/delete the rendered picture as
    // one Markdown token. A click inside the token still exposes its source.
    provide:plugin=>EditorView.atomicRanges.of(view=>view.plugin(plugin)?.decorations.pictures??Decoration.none)
  })]
}
