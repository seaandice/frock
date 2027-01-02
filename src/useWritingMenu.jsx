import {t as loc,useLanguage} from './i18n.js'
import {hint} from './shortcuts'
import {useState} from 'react'
import {EditorView} from '@codemirror/view'
import {selectAll} from '@codemirror/commands'
import {requestWorkspace} from './workspaceBridge'
import {formatRange} from './writing'
import {codeRange,afterFence} from './liveCommands'
import {sourcePosition} from './useImageInsertion'
import ActionMenu from './ActionMenu'

function targetField(field,point){
  const pos=sourcePosition(field,point)
  const {selectionStart:start,selectionEnd:end}=field
  field.focus({preventScroll:true})
  if(start===end||pos<start||pos>end)field.setSelectionRange(pos,pos)
  return field.selectionStart!==field.selectionEnd
}

function targetCM(view,point,hit){
  const {from,to}=view.state.selection.main
  const picture=hit.closest('[data-image-start]')
  const b=picture?.getBoundingClientRect()
  const at=picture?Number(point.x<b.left+b.width/2?picture.dataset.imageStart:picture.dataset.imageEnd)
    :view.posAtCoords(point,false)
  if(at!=null&&(from===to||at<from||at>to))view.dispatch({selection:{anchor:at}})
  view.focus()
  return !view.state.selection.main.empty
}

function formatSource(field,key,change){
  const edit=formatRange(field.value,field.selectionStart,field.selectionEnd,key)
  if(!edit)return
  field.focus({preventScroll:true})
  field.setSelectionRange(edit.from,edit.to)
  if(!document.execCommand('insertText',false,edit.insert)){
    field.setRangeText(edit.insert,edit.from,edit.to,'end')
    change(field.value)
  }
  field.setSelectionRange(edit.anchor,edit.head)
}

export function useWritingMenu({fileKey,mode,editor,pane,notice,desktop,change,locked,
  insertImage,insertTable,insertCode,pickCanvas,pickLogic,annotate,changeMode,setImmersive,zen}){
  useLanguage()
  const [site,setSite]=useState(null)
  const close=()=>setSite(null)
  function open(e){
    const hit=e.target
    if(e.defaultPrevented||locked||hit.closest('dialog,.ic-board,.inline-canvas-host,button,input,a,.markdown-embedded-document,.web-preview,.moge-pop,.table-tools,.code-controls,.cell-menu'))return
    if(hit.closest('td,th')&&!hit.closest('.inline-cell-input'))return
    const point={x:e.clientX,y:e.clientY}
    const field=hit.closest('.markdown-source,.inline-cell-input')
    const fence=hit.closest('.fenced-editor')
    const cm=hit.closest('.cm-editor')||fence?.querySelector('.cm-editor')
    const live=!!hit.closest('.studio-live')
    const code=!live&&!!(fence||hit.closest('.milkdown-code-block')||cm&&!cm.closest('.block-input'))
    const view=cm&&EditorView.findFromDOM(cm)
    if(code&&!view)return
    e.preventDefault()
    e.stopPropagation()
    let kind
    if(field)kind=targetField(field,point)?'selected':'caret'
    else if(view)kind=targetCM(view,point,hit)?'selected':'caret'
    else kind=editor.current?.contextAt(hit,point)
    if(!kind)return
    const section=live&&view&&!field?codeRange(view.state,view.posAtCoords(point,false)??view.state.selection.main.head):null
    setSite({point,fileKey,live,mode,kind,code,section,fence,field,view,cell:field?.matches('.inline-cell-input')})
  }
  if(!site||site.fileKey!==fileKey||site.mode!==mode||locked)return {open,popup:null}
  const {point,field,cell,code,fence,view,kind}=site
  const selected=kind!=='caret'
  const range=kind==='range'
  const selectCode=!!site.section&&mode===0
  const currentView=()=>{
    if(view)return view.dom.isConnected?view:null
    const cm=pane.current?.querySelector('.block-input .cm-editor')
    return cm?EditorView.findFromDOM(cm):null
  }
  const clipboard=command=>()=>{
    if(window.webkit?.messageHandlers?.canvas){
      requestWorkspace(desktop,'editorCommand',{command}).catch(error=>notice(error.message))
    }else if(!document.execCommand(command))notice(hint(command)?loc('请按 ','Press ')+hint(command)+loc(' 完成此操作。',' to finish.'):loc('请使用编辑菜单完成此操作。','Use the Edit menu to finish.'))
  }
  const all=()=>{
    if(field){field.focus({preventScroll:true});field.select();return}
    if(mode===2&&!code){editor.current?.selectAll();return}
    const v=currentView()
    if(v){v.focus();selectAll(v)}
  }
  const fmt=action=>()=>field?formatSource(field,action,cell?()=>field.dispatchEvent(new Event('input',{bubbles:true})):change):editor.current?.format(action)
  const formatHint=id=>cell||mode===1&&!site.live?'':hint(id)
  const items=[
    {label:loc('剪切','Cut'),icon:'cut',hint:hint('cut'),disabled:!selected||range,run:clipboard('cut')},
    {label:loc('复制','Copy'),icon:'copy',hint:hint('copy'),disabled:!selected,run:clipboard('copy')},
    {label:loc('粘贴','Paste'),icon:'paste',hint:hint('paste'),disabled:range,run:clipboard('paste')},
    {label:code?loc('全选代码','Select all code'):cell?loc('全选单元格','Select cell'):mode===0&&!site.live?loc('全选当前段落','Select paragraph'):loc('全选文档','Select document'),icon:'marquee',hint:selectCode?'':hint('selectAll'),disabled:range,run:all}
  ]
  if(site.section){
    const {from,to}=site.section
    const select=()=>{view.dispatch({selection:{anchor:from,head:to}});view.focus()}
    items.push(null,
      {label:loc('全选代码','Select all code'),icon:'marquee',hint:selectCode?hint('selectAll'):'',run:select},
      {label:loc('复制整段代码','Copy code block'),icon:'code',disabled:from===to,run:()=>{select();clipboard('copy')()}},
      {label:loc('在下方写正文','Write below'),icon:'text',hint:hint('exitCode'),run:()=>{select();afterFence(view)}})
  }else if(code){
    items.push({label:loc('复制整段代码','Copy code block'),icon:'code',run:()=>{all();clipboard('copy')()}})
    if(fence)items.push(null,{label:loc('在下方写正文','Write below'),icon:'text',hint:hint('exitCode'),run:()=>fence.querySelector('.code-controls button:last-child')?.click()})
  }else if(!range){
    if(site.live&&!cell)items.push(null,{label:loc('批注连线','Callout'),icon:'callout',hint:hint('callout'),run:annotate})
    if(selected){
      items.push(null,{label:loc('加粗','Bold'),icon:'strong',hint:formatHint('bold'),run:fmt('bold')},
        {label:loc('斜体','Italic'),icon:'italic',hint:formatHint('italic'),run:fmt('italic')},
        {label:loc('行内代码','Inline code'),icon:'code',hint:formatHint('code'),run:fmt('code')})
      if(mode!==2)items.push({label:loc('高亮','Highlight'),icon:'highlight',hint:formatHint('highlight'),run:fmt('highlight')},
        {label:loc('插入链接','Insert link'),icon:'link',hint:formatHint('link'),run:fmt('link')})
    }
    items.push(null,{label:loc('插入图片…','Insert image…'),icon:'picture',hint:hint('image'),run:insertImage})
    if(cell)items.push({label:loc('单元格操作…','Cell actions…'),icon:'table',run:()=>field.closest('td,th')?.querySelector('.moge-dots')?.click()})
    else {
      items.push({label:loc('插入表格','Insert table'),icon:'table',hint:['3 × 3',hint('table')].filter(Boolean).join(' · '),run:()=>{editor.current?.prepareTable?.();insertTable(3,3)}},
        {label:loc('插入代码块','Insert code block'),icon:'codeBlock',hint:formatHint('codeBlock')||(site.live&&hint('codeBlockAlt')),run:insertCode})
      if(mode===2||site.live&&mode===0)items.push(
        {label:loc('插入电路图…','Insert circuit…'),icon:'logicGate',run:pickLogic},
        {label:loc('插入白板…','Insert whiteboard…'),icon:'board',hint:hint('canvas'),run:pickCanvas})
    }
  }
  if(!cell)items.push(null,
    {label:mode===1?loc('返回实时编辑','Back to live editing'):loc('查看 Markdown 源码','View Markdown source'),icon:'text',hint:hint('source'),run:()=>changeMode(mode===1?0:1)},
    {label:zen?loc('退出沉浸写作','Exit distraction-free mode'):loc('沉浸写作','Distraction-free mode'),icon:zen?'restore':'expand',hint:hint('zen'),run:()=>setImmersive(!zen)})
  return {open,popup:<ActionMenu point={point} label={code||site.section?loc('代码操作','Code actions'):loc('Markdown 操作','Markdown actions')} items={items} close={close}/>}
}
