import {t as loc,useLanguage} from './i18n.js'
import {hint,titleWithKey} from './shortcuts'
import {useRef,useState,useEffect,useMemo,useDeferredValue} from 'react'
import Icon from './Icons'
import {QuickTable} from './QuickTable'
import MogeBar from './MogeBar'
import {countWords} from './writing.js'

export function WriterTools({simple,editor,continuous,canvas,logic,annotate,historyPanel,busy,mode,changeMode,outline,toggleOutline,focusMode,toggleFocus,
  typewriter,toggleTypewriter,zen,move,blocked,right,insertImage,insertCode,insertDiagram,insertTable,embeds,children}){
  useLanguage()
  const [menu,show]=useState('')
  const tools=useRef(null)
  useEffect(()=>{
    if(!menu)return
    const outside=e=>{if(!tools.current?.contains(e.target))show('')}
    const escape=e=>{
      if(e.key!=='Escape'||e.isComposing||document.querySelector('dialog[open]'))return
      e.preventDefault()
      e.stopPropagation()
      if(tools.current?.contains(document.activeElement))tools.current.querySelector('[aria-expanded=true]')?.focus()
      show('')
    }
    document.addEventListener('pointerdown',outside,true)
    document.addEventListener('focusin',outside,true)
    document.addEventListener('keydown',escape,true)
    return ()=>{
      document.removeEventListener('pointerdown',outside,true)
      document.removeEventListener('focusin',outside,true)
      document.removeEventListener('keydown',escape,true)
    }
  },[menu])
  const toggle=name=>show(menu===name?'':name)
  const action=fn=>()=>{show('');fn()}
  const more=menu==='more'
  const inserts=<>
    <button type="button" disabled={busy} aria-label={loc('批注连线','Callout')} title={titleWithKey(loc('批注连线','Callout'),'callout')}
      onClick={action(annotate)}><Icon name="callout" size={16}/><span>{loc('批注连线','Callout')}</span>{simple&&hint('callout')&&<kbd>{hint('callout')}</kbd>}</button>
    <button type="button" disabled={busy} title={mode===1&&!continuous?loc('插入代码块','Insert code block'):titleWithKey(loc('插入代码块','Insert code block'),continuous&&!hint('codeBlock')?'codeBlockAlt':'codeBlock')} aria-label={loc("插入代码块",'Insert code block')}
      onClick={action(insertCode)}><Icon name="codeBlock" size={16}/><span>{loc('代码块','Code block')}</span></button>
    {continuous&&<>
      <button type="button" disabled={busy} aria-label={loc('插入行内公式','Insert inline math')} title={loc('行内公式 · $…$','Inline math · $…$')}
        onClick={action(()=>editor.current?.formula(false))}><i className="formula-symbol" aria-hidden="true">x²</i>{simple&&loc('行内公式','Inline math')}</button>
      <button type="button" disabled={busy} aria-label={loc('插入独立公式','Insert display math')} title={loc('独立公式 · $$…$$','Display math · $$…$$')}
        onClick={action(()=>editor.current?.formula(true))}><i className="formula-symbol" aria-hidden="true">∑</i>{simple&&loc('独立公式','Display math')}</button>
    </>}
    <button type="button" disabled={busy} title={titleWithKey(loc('在光标处插入图片','Insert image at cursor'),'image')} aria-label={loc("插入图片",'Insert image')}
      onClick={action(insertImage)}><Icon name="picture" size={16}/><span>{loc('图片','Image')}</span></button>
    <QuickTable label={loc("表格",'Table')} title={hint('table')?loc('插入表格 · ','Insert table · ')+titleWithKey('3 × 3','table'):loc('插入表格','Insert table')} disabled={busy} prepare={()=>{show('');editor.current?.prepareTable()}} insert={insertTable}/>
    {mode!==1&&<>
      {simple?<div className="writer-diagram-label">{loc('逻辑图','Diagram')}</div>:<i/>}
      <button type="button" aria-label={loc('插入 Mermaid 流程图','Insert Mermaid diagram')} title={loc('插入 Mermaid 流程图','Insert Mermaid diagram')} disabled={busy}
        onClick={action(insertDiagram)}><Icon name="flowchart" size={16}/>{simple&&loc('Mermaid 流程图','Mermaid diagram')}</button>
    </>}
    {(mode===2||continuous&&mode===0)&&<>
      <button type="button" aria-label={loc("插入电路图",'Insert circuit')} title={loc("插入电路图",'Insert circuit')} disabled={busy}
        onClick={action(logic)}><Icon name="logicGate" size={16}/>{simple&&loc('电路图','Circuit')}</button>
      <button type="button" aria-label={loc("插入白板",'Insert whiteboard')} title={titleWithKey(loc('插入白板','Insert whiteboard'),'canvas')} disabled={busy}
        onClick={action(canvas)}><Icon name="board" size={16}/>{simple&&loc('白板','Whiteboard')}{simple&&hint('canvas')&&<kbd>{hint('canvas')}</kbd>}</button>
    </>}
  </>
  return <div className="writer-tools" data-simple={simple} ref={tools} onClose={e=>{if(e.target.matches('.table-export'))show('')}} onMouseDown={e=>{
    if(!e.target.closest('dialog'))e.preventDefault()
  }}>
    {(mode===0||continuous)&&<button type="button" disabled={busy} aria-label={loc("段落与文字格式",'Paragraph and text formatting')} title={loc("段落与文字格式",'Paragraph and text formatting')}
      aria-expanded={menu==='format'} onClick={()=>toggle('format')} className="writer-format">
      Aa<Icon name="chevronDown" size={12}/>
    </button>}
    {menu==='format'&&<MogeBar editor={editor} close={()=>show('')}/>}
    {simple?<>
      <button type="button" aria-label={loc("插入",'Insert')} title={loc("插入",'Insert')} disabled={busy} aria-expanded={menu==='insert'} onClick={()=>toggle('insert')}>
        <Icon name="plus" size={16}/><span>{loc('插入','Insert')}</span>
      </button>
      <div className="writer-menu writer-insert" role="group" aria-label={loc("插入内容",'Insert content')} data-open={menu==='insert'}>{inserts}</div>
    </>:inserts}
    {continuous&&<button className="writer-search" aria-label={loc("查找与替换",'Find and replace')} title={titleWithKey(loc('查找与替换','Find and replace'),'find')} onClick={action(()=>editor.current?.find())}><Icon name="search" size={16}/></button>}
    {!simple&&<>
      <button className="outline-switch" type="button" aria-label={loc("文档大纲",'Outline')} title={titleWithKey(loc('左侧文档大纲','Show outline on the left'),'outline')}
        aria-pressed={outline} onClick={action(toggleOutline)}><Icon name="chapterTree" size={17}/></button>
      <button className="zen-switch" type="button" aria-label={loc("沉浸写作",'Distraction-free mode')} title={titleWithKey(loc('沉浸写作','Distraction-free mode'),'zen')} onClick={action(zen)}><Icon name="expand" size={16}/></button>
    </>}
    <button type="button" aria-label={loc("更多文档选项",'More document options')} title={loc("更多文档选项",'More document options')} aria-expanded={more}
      onClick={()=>toggle('more')}><Icon name="more" size={21}/></button>
    {more&&<div className="writer-menu writer-options" role="group" aria-label={loc("文档选项",'Document options')}>
      <div className="moge-modes">
        {[loc('实时编辑','Live'),loc('源码','Source'),loc('增强','Rich')].map((label,i)=><button type="button" key={i} disabled={busy}
          title={titleWithKey(i===2?loc('电路图、白板、网页、视频和流程图','Circuits, whiteboards, web pages, videos and flowcharts'):label,['liveMode','source','richMode'][i])} aria-pressed={mode===i}
          onClick={action(()=>changeMode(i))}>{label}</button>)}
      </div>
      {mode===2&&<div className="writer-embeds" onClick={()=>show('')}>{embeds}</div>}
      <button className="narrow-outline" aria-pressed={outline} onClick={action(toggleOutline)}><Icon name="chapterTree" size={16}/>{loc('文档大纲','Outline')}{hint('outline')&&<kbd>{hint('outline')}</kbd>}</button>
      {mode!==1&&<>
        <button aria-pressed={focusMode} onClick={action(toggleFocus)}><Icon name="focus" size={16}/>{loc('专注模式','Focus mode')}{hint('focus')&&<kbd>{hint('focus')}</kbd>}</button>
        <button aria-pressed={typewriter} onClick={action(toggleTypewriter)}><Icon name="typewriter" size={16}/>{loc('打字机模式','Typewriter mode')}{hint('typewriter')&&<kbd>{hint('typewriter')}</kbd>}</button>
      </>}
      <button onClick={action(historyPanel)}><Icon name="clock" size={16}/>{loc('本机版本与副本','Local history and copies')}{hint('versions')&&<kbd>{hint('versions')}</kbd>}</button>
      <button onClick={action(zen)}><Icon name="expand" size={16}/>{loc('沉浸写作','Distraction-free mode')}{hint('zen')&&<kbd>{hint('zen')}</kbd>}</button>
      <hr/>
      <button disabled={blocked} onClick={action(move)}><Icon name="panel" size={16}/>{right?loc('移到左栏','Move to left pane'):loc('移到右栏','Move to right pane')}</button>
      {children}
    </div>}
  </div>
}

export function WritingStatus({text,sourceMode,rich,toggleSource,scale,zen,exit,save,dirty,saving,saveError,busy}){
  const locale=useLanguage()
  const deferred=useDeferredValue(text)
  const words=useMemo(()=>countWords(deferred).toLocaleString(locale),[deferred,locale])
  return <footer className="writing-status" onMouseDown={e=>e.preventDefault()}>
    <button type="button" disabled={busy} title={titleWithKey(loc('切换 Markdown 源码','Toggle Markdown source'),'source')} aria-pressed={sourceMode} onClick={toggleSource}>
      <Icon name={sourceMode?'pen':'code'} size={16}/><span>{sourceMode?loc('源码','Source'):rich?loc('增强','Rich'):loc('实时编辑','Live')}</span>
    </button>
    <span title={loc("中文按字，英文按词统计",'Counts Chinese characters and English words')}>{words} {loc('字词',words==='1'?'word':'words')}</span>
    <button type="button" className="status-save" title={titleWithKey(saveError?loc('重试保存','Retry save'):loc('立即保存','Save now'),'save')}
      disabled={busy||saving||!dirty} data-error={saveError} onClick={save}>
      <Icon name={saving?'refresh':saveError?'refresh':dirty?'save':'check'} size={14}/>
      <span className="document-save-status" role="status">{saving?loc('保存中','Saving'):saveError?loc('保存失败','Save failed'):dirty?loc('待保存','Unsaved'):loc('已保存','Saved')}</span>
    </button>
    {zen?<button className="exit-zen" onClick={exit} title={loc("退出沉浸写作（Esc）",'Exit distraction-free mode (Esc)')}><Icon name="restore" size={15}/>{loc('退出沉浸','Exit')}</button>:scale}
  </footer>
}
