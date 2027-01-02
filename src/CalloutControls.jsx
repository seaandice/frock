import {useImperativeHandle,useLayoutEffect,useState} from 'react'
import {createPortal} from 'react-dom'
import {EditorView} from '@codemirror/view'
import {ensureSyntaxTree,syntaxTree} from '@codemirror/language'
import {t,useLanguage} from './i18n.js'
import {isPointMark,overlapsCallout} from './calloutData.js'
import {calloutItems,updateCallouts} from './calloutState.js'
import {showPending} from './calloutMarks.js'
import Icon from './Icons'
import CalloutDialog from './CalloutDialog'
import MarkToolbar from './MarkToolbar'
import './Callouts.css'

const textItems=state=>state.field(calloutItems).filter(item=>!isPointMark(item))

function trimmedRange(state,range){
  if(!Number.isSafeInteger(range?.from)||!Number.isSafeInteger(range?.to))return null
  const from=Math.min(range.from,range.to),to=Math.max(range.from,range.to)
  if(from<0||to>state.doc.length)return null
  const text=state.sliceDoc(from,to)
  if(!text.trim())return null
  return {from:from+text.length-text.trimStart().length,to:from+text.trimEnd().length}
}

function selection(state){
  return state.selection.ranges.length===1?trimmedRange(state,state.selection.main):null
}

function selectionError(state,range,ignoreId){
  if(!range)return t('请先选中一段文字。','Select a passage first.')
  if(overlapsCallout(textItems(state),range,ignoreId))
    return t('选区和已有批注重叠，请换一段文字。','This overlaps a callout. Choose another passage.')
  let block=false
  const tree=ensureSyntaxTree(state,range.to,25)||syntaxTree(state)
  tree.iterate({...range,enter({name,from,to}){
    if(from>=range.to||to<=range.from)return false
    if(['Table','FencedCode','CodeBlock','HTMLBlock','Image'].includes(name)||
       (name==='Paragraph'&&state.sliceDoc(from,from+2)==='$$')){
      block=true
      return false
    }
  }})
  if(block)return t('请选择正文文字，避开代码块、表格和嵌入内容。','Choose prose outside code blocks, tables and embeds.')
  return ''
}

function makeItem(range){
  const id=Array.from(crypto.getRandomValues(new Uint8Array(12)),v=>v.toString(16).padStart(2,'0')).join('')
  return {...range,id,kind:'wave',stroke:'#3574c5',fill:'#eaf3ff',text:'',align:'right'}
}
const covers=(item,pos)=>item&&item.from<=pos&&item.to>=pos
const phrase=(doc,item)=>item.orphan?item.quote:doc.sliceString(item.from,item.to)

export default function CalloutControls({ref,editor}){
  useLanguage()
  const [session,setSession]=useState(null)
  const [tools,setTools]=useState(null)
  const [error,setError]=useState('')
  const picking=session&&session.step!=='edit'
  const view=editor.current

  function finish(){
    setSession(null)
    setError('')
    const v=editor.current
    if(!v?.dom.isConnected)return
    if(session?.step==='target')v.dispatch({effects:showPending.of(null)})
    requestAnimationFrame(()=>{if(v.dom.isConnected&&!document.querySelector('dialog[open]'))v.focus()})
  }

  function open(id){
    const v=editor.current
    if(!v?.dom.isConnected||v.state.readOnly||v.composing)return
    if(session?.step==='target'||session?.step==='detached'){selected();return}
    const {state}=v,items=textItems(state),range=selection(state)
    const {head,empty}=state.selection.main
    const existing=items.find(i=>id?i.id===id:!i.orphan&&(
      empty?(covers(i,head)||covers(i.target,head)):
      range&&[i,i.target].some(r=>r&&r.from<=range.from&&range.to<=r.to)))
    if(id&&!existing)return
    setError('')
    if(existing){
      setSession({step:existing.orphan?'detached':'edit',doc:state.doc,item:existing,editing:true})
      return
    }
    const message=range&&selectionError(state,range)
    if(!range||message){
      setError(message||'')
      setSession({step:'source',doc:state.doc})
    }else setSession({step:'edit',doc:state.doc,item:makeItem(range),editing:false})
  }

  function underline(input){
    const v=editor.current
    if(!v?.dom.isConnected||v.state.readOnly)return t('文档不可编辑。','This document is read-only.')
    if(session||v.composing)return t('请先完成当前编辑。','Finish the current edit first.')
    const range=trimmedRange(v.state,input)
    const all=v.state.field(calloutItems)
    const existing=range&&all.find(i=>i.kind==='underline'&&!i.orphan&&i.from===range.from&&i.to===range.to)
    if(!existing){
      const error=selectionError(v.state,range)
      if(error)return error
    }
    const next=existing?all.filter(i=>i!==existing):[...all,{...makeItem(range),kind:'underline'}]
    return updateCallouts(v,next)?'':t('请结束输入后重试。','Finish typing and try again.')
  }

  useImperativeHandle(ref,()=>({
    open,underline,setTools,busy:()=>!!session,
    invalidate(){setSession(null);setTools(null);setError('')}
  }))

  useLayoutEffect(()=>{
    if(!picking||!view)return
    function escape(e){
      if(e.key!=='Escape'||e.isComposing||document.querySelector('dialog[open]'))return
      if(!view.dom.closest('.folder-document')?.contains(e.target))return
      e.preventDefault()
      e.stopPropagation()
      view.dispatch({effects:showPending.of(null)})
      setSession(null)
      setError('')
      view.focus()
    }
    window.addEventListener('keydown',escape,true)
    return ()=>window.removeEventListener('keydown',escape,true)
  },[picking,view])

  if(!session&&tools){
    const host=view?.dom.closest('.folder-document')
    return host?createPortal(<MarkToolbar key={tools.item.id} {...tools}/>,host):null
  }
  if(!session||!view||session.doc!==view.state.doc)return null
  const {item,step,editing,doc}=session
  const items=textItems(view.state)
  const current=()=>view.dom.isConnected&&!view.state.readOnly&&session.doc===view.state.doc&&
    (!editing||view.state.field(calloutItems).includes(item))
  function commit(next){
    if(!current()){finish();return}
    const all=view.state.field(calloutItems)
    const updated=!editing?[...all,next]:next?all.map(i=>i.id===item.id?next:i):all.filter(i=>i.id!==item.id)
    if(!updateCallouts(view,updated)){
      setError(t('请结束输入后重试。','Finish typing and try again.'))
      return
    }
    finish()
  }
  function pickTarget(next){
    if(!current()){finish();return}
    setError('')
    setSession({...session,step:'target',draft:next})
    view.dispatch({effects:showPending.of(next),selection:{anchor:next.to}})
    requestAnimationFrame(()=>{if(view.dom.isConnected)view.focus()})
  }
  function selected(){
    const range=selection(view.state)
    const message=selectionError(view.state,range,editing?item.id:null)
    if(message){setError(message);return}
    setError('')
    if(step==='source'){open();return}
    if(step==='detached'){
      const {id,kind,stroke,fill,align,text}=item
      const reattached={id,kind,stroke,fill,align,text,...range}
      if(item.target)pickTarget(reattached)
      else commit(reattached)
      return
    }
    const {draft}=session
    if(range.from<draft.to&&range.to>draft.from){
      setError(t('起点和目标不能重叠。','Choose text outside the source.'))
      return
    }
    commit({...draft,target:range})
  }
  const remove=()=>commit(null)
  if(step==='edit')return <CalloutDialog item={item} source={phrase(doc,item)} editing={editing}
    targetText={item.target?phrase(doc,item.target):''} onApply={commit} onPickTarget={pickTarget}
    onRemove={remove} onCancel={finish} error={error}/>
  const host=view.dom.closest('.folder-document')
  if(!host)return null
  const detached=step==='detached'
  return createPortal(<div className="callout-pickbar" onMouseDown={e=>{if(!e.target.closest('select'))e.preventDefault()}}>
    <Icon name="callout" size={17}/>
    <span role="status">{error||(step==='target'?t('选中箭头指向的文字','Select the destination text'):
      detached?t('请重新选中原文','Select a new source passage'):
      t('选中要标记的文字','Select text to mark'))}</span>
    {step==='source'&&items.length>0&&<select value="" aria-label={t('已有批注','Existing callouts')} onChange={e=>{
      const i=items.find(x=>x.id===e.target.value)
      if(!i)return
      if(!i.orphan)view.dispatch({selection:{anchor:i.from,head:i.to},effects:EditorView.scrollIntoView(i.from,{y:'center'})})
      open(i.id)
    }}>
      <option value="" disabled>{t('已有批注','Callouts')} · {items.length}</option>
      {items.map(i=><option key={i.id} value={i.id}>{i.orphan?'⚠ ':''}{phrase(doc,i).slice(0,48)}</option>)}
    </select>}
    {detached?<><span className="callout-lost" title={item.text}>{item.quote}{item.kind!=='underline'&&' → '+(item.text||item.target?.quote)}</span>
      <button type="button" className="callout-confirm" onClick={selected}>{t('重新定位','Reattach')}</button>
      <button type="button" onClick={remove}>{t('删除批注','Remove')}</button></>:
      <button type="button" className="callout-confirm" onClick={selected}>{step==='source'?t('下一步','Next'):t('确认连线','Connect')}</button>}
    <button type="button" onClick={finish}>{t('取消','Cancel')}</button>
  </div>,host)
}

