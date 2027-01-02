import {t as loc,language as uiLanguage,useLanguage} from './i18n.js'
import {useDeferredValue,useImperativeHandle,useLayoutEffect,useMemo,useRef} from 'react'
import {Compartment,EditorState,Prec,Transaction} from '@codemirror/state'
import {EditorView,keymap,drawSelection,highlightActiveLine,placeholder} from '@codemirror/view'
import {defaultKeymap,history,historyKeymap,selectAll,undo,redo} from '@codemirror/commands'
import {bracketMatching,indentUnit,syntaxHighlighting} from '@codemirror/language'
import {closeBrackets,closeBracketsKeymap} from '@codemirror/autocomplete'
import {search,openSearchPanel,searchKeymap,highlightSelectionMatches} from '@codemirror/search'
import {markdown,markdownLanguage} from '@codemirror/lang-markdown'
import {languages} from '@codemirror/language-data'
import {classHighlighter} from '@lezer/highlight'
import {HeadingIndex} from './HeadingIndex'
import CalloutControls from './CalloutControls'
import {calloutLayer} from './calloutMarks.js'
import {quickMarks} from './quickMarks.js'
import {calloutHistory,calloutItems,replaceCallouts} from './calloutState.js'
import {CALL_OUT_MARKER,mapCallouts,readCallouts,writeCallouts} from './calloutData.js'
import {startEquation,exitEquation,insertFormula} from './liveMath'
import {liveDecorations} from './liveDecorations'
import {bindBlockExit,codeExitState,noteBody,pendingLine,clearEmptyLine,leaveBlock,tableBoundary} from './codeExit'
import {fenceCompletion,liveFenceBoundary,enter,tab,backspace,codeBlock,insertBlock,insertDiagram,format,afterFence,replace,fenceAt,toggleTask,unwrapPaste,selectLiveRegion} from './liveCommands'
import {bindRegion} from './regionSelect'
import {inputText} from './writing'
import {sourceRange} from './ai/assistant'
import {markdownImages} from './imageFiles'
import {blocks,serialize} from './mogeText'
import {remember,recall,trackSurface} from './readingPosition'
import './Moge.css'
import './LiveEditor.css'

const labels={'Find':'查找','Replace':'替换','next':'下一处','previous':'上一处','all':'全部选中','match case':'区分大小写','regexp':'正则','by word':'全词','replace':'替换','replace all':'全部替换','close':'关闭','Go to line':'跳转到行','go':'跳转',
  'current match':'当前匹配','on line':'所在行','replaced match on line $':'已替换第 $ 行的匹配项','replaced $ matches':'已替换 $ 处'}
const language=markdown({base:markdownLanguage,codeLanguages:languages,addKeymap:false,completeHTMLTags:false})
const display=new Compartment(),controls=new Compartment(),lock=new Compartment()
const readonly=value=>[EditorView.editable.of(!value),EditorState.readOnly.of(value)]
function inputs(prefs){
  return [EditorState.tabSize.of(prefs.indent),indentUnit.of(' '.repeat(prefs.indent)),
    prefs.autoFence?fenceCompletion:[],
    prefs.pairs?[closeBrackets(),keymap.of(closeBracketsKeymap)]:[]]
}
function keyset(ctx){
  const mods={b:'bold',i:'italic',e:'code',k:'link','Shift-x':'strike','Shift-h':'highlight'}
  return [
    {key:'Enter',run:v=>startEquation(v)||enter(v,ctx.current.prefs)},
    {key:'Shift-Enter',run:v=>enter(v,ctx.current.prefs,true)},
    {key:'Mod-Enter',run:v=>exitEquation(v)||afterFence(v)||toggleTask(v)},
    {key:'ArrowDown',run:v=>!ctx.current.sourceMode&&leaveBlock(v,1)},
    {key:'ArrowUp',run:v=>!ctx.current.sourceMode&&leaveBlock(v,-1)},
    {key:'Backspace',run:backspace},
    {key:'Tab',run:v=>tab(v),shift:v=>tab(v,true)},
    {key:'Mod-Alt-c',run:codeBlock},{key:'Mod-Shift-k',run:codeBlock},
    ...Object.entries(mods).map(([key,value])=>({key:'Mod-'+key,run:v=>format(v,value)})),
    ...Array.from({length:7},(_,i)=>({key:'Mod-Alt-'+i,run:v=>format(v,'h'+i)}))
  ].map(spec=>({...spec,run:view=>!view.state.readOnly&&!view.composing&&spec.run(view)}))
}
function imageSite(view,point){
  if(!view||view.state.readOnly)return null
  const target=point?document.elementFromPoint(point.x,point.y):document.activeElement
  if(target?.closest('.ic-board,dialog,.cell-preview'))return null
  const field=target?.closest('.inline-cell-input')
  if(field){
    const pos=field.selectionEnd
    return items=>{
      if(!field.isConnected)return false
      field.focus()
      field.setSelectionRange(pos,pos)
      return document.execCommand('insertText',false,markdownImages(items))
    }
  }
  const pos=point?view.posAtCoords(point,false):view.state.selection.main.head
  if(pos==null||fenceAt(view.state,pos))return null
  const mark=view.imageAnchor={pos,selection:view.state.selection}
  return items=>{
    if(!view.dom.isConnected||view.imageAnchor!==mark)return false
    view.imageAnchor=null
    if(view.state.readOnly||view.composing||fenceAt(view.state,mark.pos))return false
    const insert=markdownImages(items)
    const {anchor,head}=view.state.selection.main
    const after=p=>p>=mark.pos?p+insert.length:p
    if(point||mark.selection===view.state.selection)
      return replace(view,mark.pos,mark.pos,insert)
    return replace(view,mark.pos,mark.pos,insert,after(anchor),after(head),view.hasFocus)
  }
}
// CodeMirror reads labels once when a panel opens. Keep the existing
// controls, query and focus when changing languages with Find open.
function refreshSearch(view){
  const panel=view.dom.querySelector('.cm-panel.cm-search')
  if(!panel)return
  for(const field of panel.querySelectorAll('.cm-textfield')){
    const label=view.state.phrase(field.name==='replace'?'Replace':'Find')
    field.placeholder=label
    field.setAttribute('aria-label',label)
  }
  const keys={next:'next',prev:'previous',select:'all',replace:'replace',replaceAll:'replace all'}
  for(const button of panel.querySelectorAll('button')){
    if(button.name==='close')button.setAttribute('aria-label',view.state.phrase('close'))
    else if(keys[button.name])button.textContent=view.state.phrase(keys[button.name])
  }
  const checks={case:'match case',re:'regexp',word:'by word'}
  for(const field of panel.querySelectorAll('label input')){
    if(checks[field.name]&&field.nextSibling?.nodeType===3)
      field.nextSibling.textContent=view.state.phrase(checks[field.name])
  }
}

function surface(source,decorations){
  return [
    EditorState.phrases.of(uiLanguage()==='en'?{}:labels),
    placeholder(loc('写下想法，或粘贴 Markdown…','Write an idea or paste Markdown…')),
    EditorView.contentAttributes.of({'aria-label':source?loc('Markdown 源码','Markdown source'):loc('连续编辑正文','Continuous text editor'),autocorrect:'off',autocapitalize:'off',spellcheck:'false'}),
    source?highlightActiveLine():[liveFenceBoundary,tableBoundary,decorations]]
}

// One CodeMirror document owns the entire Markdown string, selection and undo history.
// Reading and source modes swap only decorations; rendered HTML never becomes the file.
export default function LiveEditor(props){
  const locale=useLanguage()
  const {ref,fileKey,text,readOnly,sourceMode,prefs,outline,focusMode,typewriter}=props
  const root=useRef(null),mount=useRef(null),editor=useRef(null),ctx=useRef(props)
  const decorations=useRef(null),callouts=useRef(null)
  const markTool=useRef(null)
  const {pendingMark}=props
  useLayoutEffect(()=>{ctx.current=props})
  useImperativeHandle(ref,()=>({
    assistantSelection(raw){
      const view=editor.current
      if(!view || view.state.selection.ranges.length!==1) return null
      const {from,to}=view.state.selection.main
      const gap=pendingLine(view.state)
      const pos=p=>gap&&p>gap.from?p-Math.min(p-gap.from,gap.to-gap.from):p
      return pos(from)!==pos(to) && noteBody(view.state)===inputText(raw) ? sourceRange(raw,pos(from),pos(to)) : null
    },
    assistantApply({from,to,insert,before}){
      const view=editor.current
      if(!view||view.composing||noteBody(view.state)!==before)return false
      const gap=pendingLine(view.state)
      const pos=p=>gap&&p>=gap.from?p+gap.to-gap.from:p
      return replace(view,pos(from),pos(to),insert)
    },
    callout:()=>callouts.current?.open(),
    format:name=>format(editor.current,name),
    codeBlock:()=>codeBlock(editor.current),
    formula:display=>insertFormula(editor.current,display),
    selectAll:()=>selectAll(editor.current),
    find:()=>openSearchPanel(editor.current),
    imageTarget:point=>imageSite(editor.current,point),
    prepareTable(){},
    insertTable(rows,cols){
      const row=Array(cols).fill('')
      const table=serialize([row.map((_,i)=>loc('列 ','Column ')+(i+1)),...Array(rows-1).fill(row)],row)
      return insertBlock(editor.current,table)
    },
    insertBlock(lang,value){
      const body='```'+lang+'\n'+value+'\n```'
      return lang==='mermaid'?insertDiagram(editor.current,body):insertBlock(editor.current,body)
    },
    contextAt:()=>editor.current?.state.selection.main.empty?'caret':'selected'
  }),[])
  useLayoutEffect(()=>{
    markTool.current=quickMarks(callouts)
    decorations.current=[liveDecorations(ctx),calloutLayer(id=>callouts.current?.open(id)),markTool.current]
    const initial=ctx.current,{body:doc,items}=readCallouts(initial.text)
    const cursor=Math.min(doc.length,Math.max(0,recall(fileKey).cursor||0))
    let frame,alive=true
    const view=new EditorView({
      parent:mount.current,doc,selection:{anchor:cursor},
      extensions:[
        lock.of(readonly(initial.readOnly)),language,
        EditorState.allowMultipleSelections.of(true),history({minDepth:150}),codeExitState,calloutHistory(items),EditorView.lineWrapping,drawSelection(),bracketMatching(),
        syntaxHighlighting(classHighlighter),
        search({top:true}),highlightSelectionMatches(),
        display.of(surface(initial.sourceMode,decorations.current)),
        Prec.highest(keymap.of(keyset(ctx))),
        controls.of(inputs(initial.prefs)),
        keymap.of([...searchKeymap,...historyKeymap,...defaultKeymap]),
        EditorView.domEventHandlers({
          click(e){
            const link=e.target.closest('[data-target]')
            if(!link||!(e.metaKey||e.ctrlKey))return false
            const href=link.dataset.target
            if(/^https?:\/\//i.test(href))ctx.current.openLink(href)
            return true
          },
          beforeinput(e,v){
            if(v.state.readOnly||e.isComposing||v.composing||!e.cancelable)return false
            if(e.inputType==='historyUndo')return undo(v)
            if(e.inputType==='historyRedo')return redo(v)
            if(v.state.selection.ranges.length>1){
              if(e.inputType!=='insertText'||e.data==null)return false
              v.dispatch(v.state.replaceSelection(e.data),{userEvent:'input.type',scrollIntoView:true})
              return true
            }
            const sel=v.state.selection.main
            if(sel.empty)return false
            if(e.inputType==='insertText'&&e.data!=null&&v.state.doc.lineAt(sel.from).number!==v.state.doc.lineAt(sel.to).number)
              return replace(v,sel.from,sel.to,e.data)
            return false
          },
          paste(e,v){
            if(v.state.readOnly||v.state.selection.ranges.length>1||ctx.current.sourceMode||fenceAt(v.state,v.state.selection.main.head))return false
            const value=e.clipboardData?.getData('text/plain')
            if(!value)return false
            const unwrapped=unwrapPaste(value)
            if(value===unwrapped)return false
            v.dispatch(v.state.replaceSelection(unwrapped),{userEvent:'input.paste',scrollIntoView:true})
            return true
          }
        }),
        EditorView.updateListener.of(u=>{
          if(u.docChanged){
            const anchor=u.view.imageAnchor
            if(anchor)anchor.pos=u.changes.mapPos(anchor.pos,-1)
            callouts.current?.invalidate()
          }
          const next=u.state.field(calloutItems)
          if((u.docChanged||u.startState.field(calloutItems)!==next)&&!u.transactions.some(t=>t.annotation(Transaction.remote))){
            let items=next
            const gap=pendingLine(u.state)
            if(gap&&items.length){
              const strip=u.state.changes({from:gap.from,to:gap.to})
              items=mapCallouts(items,strip,strip.apply(u.state.doc),u.state.doc)
            }
            const raw=writeCallouts(noteBody(u.state),items,u.view.markdownRaw)
            u.view.markdownRaw=raw
            ctx.current.onChange(raw)
          }
          if(u.docChanged||u.selectionSet)remember(fileKey,{cursor:u.state.selection.main.head})
          if((u.docChanged||u.selectionSet)&&ctx.current.typewriter&&u.view.hasFocus){
            cancelAnimationFrame(frame)
            frame=requestAnimationFrame(()=>{
              if(!alive||!u.view.hasFocus)return
              const pos=u.view.coordsAtPos(u.view.state.selection.main.head)
              const box=pane.getBoundingClientRect()
              if(pos)pane.scrollTop+=(pos.top+pos.bottom-box.top-box.bottom)/2
            })
          }
        })
      ]
    })
    view.markdownRaw=initial.text
    editor.current=view
    const pane=view.dom.closest('.markdown-workspace')
    const stop=trackSurface(pane,fileKey,'continuous')
    const removeBlockExit=bindBlockExit(view,pane,ctx)
    const unbind=bindRegion(view.contentDOM,()=>selectLiveRegion(view,ctx.current.sourceMode))
    const native=e=>{
      if(document.activeElement!==view.contentDOM||view.composing||view.state.readOnly)return
      e.preventDefault()
      if(e.detail==='redo')redo(view)
      else undo(view)
    }
    window.addEventListener('studio-history-key',native)
    if(!doc.length)view.focus()
    return ()=>{
      alive=false
      cancelAnimationFrame(frame)
      window.removeEventListener('studio-history-key',native)
      removeBlockExit();unbind();stop();view.destroy();editor.current=null
    }
  },[fileKey,decorations,markTool])
  useLayoutEffect(()=>{
    const v=editor.current
    v.dispatch({effects:lock.reconfigure(readonly(readOnly))})
  },[readOnly])
  useLayoutEffect(()=>{
    const v=editor.current
    v.dispatch({effects:controls.reconfigure(inputs(prefs))})
  },[prefs])
  useLayoutEffect(()=>{
    const v=editor.current
    if(sourceMode)clearEmptyLine(v)
    v.dispatch({effects:display.reconfigure(surface(sourceMode,decorations.current)),scrollIntoView:v.hasFocus})
    refreshSearch(v)
  },[sourceMode,decorations,locale])
  useLayoutEffect(()=>{
    const v=editor.current
    if(v.markdownRaw!==text){
      const {body,items}=readCallouts(text)
      v.markdownRaw=text
      v.dispatch({changes:{from:0,to:v.state.doc.length,insert:body},effects:replaceCallouts.of(items),annotations:[Transaction.remote.of(true),Transaction.addToHistory.of(false)]})
    }
  },[text])
  useLayoutEffect(()=>{
    if(sourceMode||!pendingMark?.current||pendingMark.current.fileKey!==fileKey)return
    const frame=requestAnimationFrame(()=>{
      const v=editor.current,request=pendingMark.current
      if(!v||request?.fileKey!==fileKey)return
      pendingMark.current=null
      const {kind,pointer,selection}=request
      let range
      if(selection?.text){
        const text=inputText(selection.text),body=v.state.doc.toString()
        const from=Number.isInteger(selection.from)?inputText(ctx.current.text.slice(0,selection.from)).length:
          body.indexOf(text)===body.lastIndexOf(text)?body.indexOf(text):-1
        if(from>=0&&body.startsWith(text,from))range={from,to:from+text.length}
      }
      v.plugin(markTool.current)?.start(kind,pointer,range)
    })
    return ()=>cancelAnimationFrame(frame)
  },[fileKey,sourceMode,markTool,pendingMark])
  const delayed=useDeferredValue(text)
  const entries=useMemo(()=>outline?blocks(inputText(delayed)).filter(b=>b.level).map((b,i)=>({
    key:'h'+i,position:b.start,label:b.title,level:b.level
  })):[],[delayed,outline])
  function jump(item){
    const v=editor.current,pos=Math.min(item.position,v.state.doc.length)
    v.dispatch({selection:{anchor:pos},effects:EditorView.scrollIntoView(pos,{y:'start',yMargin:22})})
    v.focus()
  }
  function targets(){
    const v=editor.current
    if(!v)return []
    return entries.map(h=>({getBoundingClientRect:()=>({top:v.documentTop+v.lineBlockAt(Math.min(h.position,v.state.doc.length)).top*v.scaleY})}))
  }
  return <div className="markdown-editor-layout moge-layout studio-live" ref={root} data-source={sourceMode}>
    <article className={'moge markdown'+(typewriter?' typewriter':'')+(focusMode?' live-focus':'')} ref={mount}/>
    {!sourceMode&&<CalloutControls key={fileKey} ref={callouts} editor={editor}/>}
    {sourceMode&&text.includes(CALL_OUT_MARKER)&&readCallouts(text).items.length>0&&
      <details className="callout-source-data">
        <summary>{loc('文件末尾的批注数据（只读）','Callout data at the end of the file (read-only)')}</summary>
        <pre>{text.slice(text.lastIndexOf(CALL_OUT_MARKER))}</pre>
      </details>}
    {outline&&<HeadingIndex entries={entries} fileKey={fileKey} host={outline} root={root} getTargets={targets} jump={jump}/>}
  </div>
}
