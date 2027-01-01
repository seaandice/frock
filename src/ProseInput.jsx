import {t as loc,useLanguage} from './i18n.js'
import {useLayoutEffect,useRef} from 'react'
import {EditorState,StateField,RangeSet,Prec,Transaction} from '@codemirror/state'
import {EditorView,Decoration,WidgetType,keymap} from '@codemirror/view'
import {defaultKeymap,history,historyKeymap,selectAll} from '@codemirror/commands'
import {renderMath} from './mathRender'
import {bindRegion} from './regionSelect'
import {proseSpans} from './mogeText'
import {showPicture} from './showPicture'

class Picture extends WidgetType {
  constructor(images,spec){super();this.images=images;this.spec=spec}
  eq(other){
    const {src,alt,title,from,to}=this.spec
    return other.images===this.images&&other.spec.src===src&&other.spec.alt===alt&&other.spec.title===title&&other.spec.from===from&&other.spec.to===to
  }
  toDOM(view){
    const img=document.createElement('img')
    const {src,alt,title,from,to}=this.spec
    img.className='note-picture'
    img.draggable=false
    img.dataset.imageStart=from
    img.dataset.imageEnd=to
    img.addEventListener('mousedown',event=>{
      if(event.button!==0)return
      event.preventDefault()
      const box=img.getBoundingClientRect()
      view.dispatch({selection:{anchor:event.clientX<box.left+box.width/2?from:to}})
      view.focus()
    })
    img.releasePicture=showPicture(img,this.images,src,alt,title,()=>view.requestMeasure())
    return img
  }
  destroy(dom){dom.releasePicture?.()}
  ignoreEvent(event){return event.type==='mousedown'}
}

class Formula extends WidgetType {
  constructor({value,display,a,b}){super();Object.assign(this,{value,display,a,b})}
  eq(other){return other.value===this.value&&other.display===this.display&&other.a===this.a&&other.b===this.b}
  toDOM(view){
    const span=document.createElement('span')
    renderMath(span,this.value,this.display)
    span.addEventListener('mousedown',event=>{
      if(event.button!==0)return
      event.preventDefault()
      const anchor=this.a+view.state.sliceDoc(this.a,this.b).trimEnd().length
      view.dispatch({selection:{anchor}})
      view.focus()
    })
    return span
  }
  ignoreEvent(event){return event.type==='mousedown'}
}
const spans=StateField.define({
  create:state=>proseSpans(state.doc.toString()),
  update:(value,tr)=>tr.docChanged?proseSpans(tr.newDoc.toString()):value,
})
const syntax=images=>EditorView.decorations.compute([spans,'selection'],state=>{
  const {from:start,to:end}=state.selection.main
  const ranges=[]
  const mark=(from,to,kind)=>{
    if(to>from)ranges.push(Decoration.mark({class:'prose-'+kind}).range(from,to))
  }
  for(const spec of state.field(spans)){
    const {kind,from,to,a,b}=spec
    if(kind==='image'){
      if(images&&!state.sliceDoc(from,to).includes('\n'))
        ranges.push(Decoration.replace({widget:new Picture(images,spec)}).range(from,to))
      continue
    }
    if(kind==='prefix'){mark(from,to,'marker');continue}
    const inside=start<to&&end>from
    if(kind==='math'&&!inside){
      ranges.push(Decoration.replace({widget:new Formula(spec)}).range(from,to))
      continue
    }
    mark(a,b,kind)
    for(const [left,right] of [[from,a],[b,to]]){
      if(left===right)continue
      if(inside)mark(left,right,'marker')
      else ranges.push(Decoration.replace({}).range(left,right))
    }
  }
  return ranges.length?Decoration.set(ranges,true):RangeSet.empty
})

// Keep a single editor instance through composition, autosaves and menu changes.
// Editing transactions touch only this block. Delimiters remain in the Markdown.
export default function ProseInput({ref,value,level,empty,readOnly,typewriter,onChange,onKey,onPaste,onBlur,images,imageBookmark}){
  const locale=useLanguage()
  const mount=useRef(null),handlers=useRef(null)
  useLayoutEffect(()=>{handlers.current={value,typewriter,onChange,onKey,onPaste,onBlur}})
  useLayoutEffect(()=>{
    let frame
    function reveal(view){
      cancelAnimationFrame(frame)
      frame=requestAnimationFrame(()=>{
        if(!view.hasFocus||!view.dom.isConnected)return
        const pane=view.dom.closest('.markdown-workspace')
        const caret=view.coordsAtPos(view.state.selection.main.head)
        if(!pane||!caret)return
        const box=pane.getBoundingClientRect()
        if(handlers.current.typewriter)pane.scrollTop+=(caret.top+caret.bottom-box.top-box.bottom)/2
        else if(caret.bottom>box.bottom-14)pane.scrollTop+=caret.bottom-box.bottom+24
        else if(caret.top<box.top+8)pane.scrollTop+=caret.top-box.top-18
      })
    }
    const view=new EditorView({
      parent:mount.current,doc:handlers.current.value,
      extensions:[
        EditorState.readOnly.of(readOnly),EditorView.editable.of(!readOnly),
        EditorView.contentAttributes.of({'aria-label':loc('编辑正文','Edit text'),spellcheck:'false',autocapitalize:'off',autocorrect:'off'}),
        EditorView.lineWrapping,history(),spans,syntax(images),
        EditorView.atomicRanges.of(v=>Decoration.set(v.state.field(spans)
          .filter(s=>s.kind==='image'&&images&&!v.state.sliceDoc(s.from,s.to).includes('\n'))
          .map(s=>Decoration.mark({}).range(s.from,s.to)),true)),
        EditorView.scrollHandler.of(v=>{reveal(v);return true}),
        Prec.highest(EditorView.domEventHandlers({
          keydown:(e,v)=>!readOnly&&!e.isComposing&&!v.composing&&e.keyCode!==229&&handlers.current.onKey(e,v),
          paste:(e,v)=>!readOnly&&handlers.current.onPaste(e,v),
          blur:e=>{handlers.current.onBlur(e);return false},
        })),
        keymap.of([...historyKeymap,...defaultKeymap]),
        EditorView.updateListener.of(u=>{
          const mark=imageBookmark?.current
          if(u.docChanged&&mark?.view===u.view){mark.pos=u.changes.mapPos(mark.pos,-1);mark.typed=true}
          if(u.docChanged&&u.state.doc.toString()!==handlers.current.value)handlers.current.onChange(u.state.doc.toString(),u)
          if(u.docChanged||u.selectionSet||u.focusChanged)reveal(u.view)
        })
      ]
    })
    ref.current=view
    const unbind=bindRegion(view.contentDOM,()=>selectAll(view))
    return ()=>{
      cancelAnimationFrame(frame)
      unbind()
      ref.current=null
      view.destroy()
    }
  },[ref,readOnly,images,imageBookmark])
  useLayoutEffect(()=>{
    ref.current.contentDOM.setAttribute('aria-label',loc('编辑正文','Edit text'))
  },[ref,locale])
  useLayoutEffect(()=>{
    const v=ref.current
    if(v.state.doc.toString()!==value)v.dispatch({
      changes:{from:0,to:v.state.doc.length,insert:value},annotations:Transaction.addToHistory.of(false)
    })
  },[ref,value])
  useLayoutEffect(()=>{
    const view=ref.current
    if(view?.hasFocus)view.dispatch({scrollIntoView:true})
  },[ref,typewriter])
  return <div className={'block-input level-'+level}>
    {empty&&<span className="empty-hint" aria-hidden="true">{loc('开始写作…','Start writing…')}</span>}
    <div ref={mount}/>
  </div>
}
