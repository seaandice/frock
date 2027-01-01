import {t,useLanguage} from './i18n.js'
import {useImperativeHandle,useLayoutEffect,useMemo,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import {fromEvent,hint,useShortcuts} from './shortcuts'
import {chat} from './ai/providers'
import {correctionMessages,reviewDrawing} from './ai/drawingReview'
import {loadSettings} from './ai/settings'
import {buildDrawing,diagramContext,diagramKind,drawingMessages} from './ai/diagramPlan'
import ModelSettings,{ModelPicker} from './ModelSettings'
import DiagramPreview from './DiagramPreview'
import DrawingStandards from './DrawingStandards'
import {useSettings} from './studioPreferences'
import {standardFor,templateFor} from './ai/drawingStandards'
import {diagramTemplates} from './ai/diagramTemplates'
import Icon from './Icons'
import './DiagramAI.css'

const stop=e=>e.stopPropagation()
const modes={
  circuit:{get name(){return t('电路逻辑图','Circuit diagram')},get placeholder(){return t('描述输入、输出，或想实现的逻辑…','Describe the inputs, outputs, or logic…')}},
  board:{get name(){return t('无限画布','Infinite canvas')},get placeholder(){return t('描述主题和卡片之间的关系…','Describe a topic and how the cards relate…')}},
  free:{get name(){return t('自由逻辑图','Freeform diagram')},get placeholder(){return t('描述流程、判断条件和分支去向…','Describe the steps, conditions, and branches…')}},
}

function TemplatePicker({kind,standard,sample,onSelect,onPreview}){
  const choices=diagramTemplates[kind]
  return <div className="draw-template">
    <label>{t('参考模板','Template')}
      <select aria-label={t('本次参考模板','Template for this drawing')} value={standard.template} onChange={e=>onSelect(e.target.value)}>
        <option value="auto">{t('自动匹配','Auto')}{standard.template==='auto'&&sample?' · '+sample.label:''}</option>
        {choices.map(t=><option key={t.id} value={t.id}>{t.label}</option>)}
        <option value="none">{t('不使用模板','None')}</option>
      </select>
    </label>
    {sample&&<button type="button" onClick={onPreview} title={t('在本机预览和添加，无需请求 AI','Preview and add locally without sending an AI request')}>{t('预览模板','Preview template')}</button>}
  </div>
}

export function DrawingButton({ref,title,disabled,onOpen,expanded=false}) {
  useLanguage()
  const label=t('AI 绘图','AI Drawing')+(title?' · '+title:'')
  return <button ref={ref} type="button" className="diagram-ai-button controls" title={label}
    aria-label={label} aria-haspopup="dialog" aria-expanded={expanded} disabled={disabled}
    onPointerDown={stop} onDoubleClick={stop} onClick={e=>{stop(e);onOpen()}}>
    AI<span aria-hidden="true">✦</span>
  </button>
}

function WireDetails({drawing,kind}){
  const ends=new Set(drawing.added.edges.flatMap(e=>[e.fromNode,e.toNode]))
  const names=new Map(drawing.doc.nodes.filter(n=>ends.has(n.id)).map(n=>
    [n.id,String(n.moyuTitle||n.label||n.text||t('未命名节点','Untitled node')).slice(0,96)]))
  return <details className="draw-wire-details">
    <summary>{kind==='circuit'?t('查看接线和公式','View wiring and formulas'):t('查看连线标注','View labels')}</summary>
    <ol>{drawing.added.edges.map(e=><li key={e.id}>
      <span>{names.get(e.fromNode)} → {names.get(e.toNode)}</span>
      <strong>{e.label||t('未标注','Unlabeled')}</strong>
    </li>)}</ol>
  </details>
}

function DrawingReview({review,missingLabels,confirmed,confirm,pending}){
  const {truth,failed,issues,repeated}=review
  const first=failed[0]
  return <>
    {truth&&<details className="draw-truth" data-pass={!first}>
      <summary>{truth.name} {t('· 接线验证','· Wiring check')} {truth.passed}/{truth.total}<span>{t('真值表','Truth table')}</span></summary>
      <table>
        <thead><tr><th>{t('输入','Input')} {truth.inputNames.join(' ')}</th>
          <th>{t('预期','Expected')} {truth.outputNames.join(' ')}</th><th>{t('实际','Actual')} {truth.outputNames.join(' ')}</th></tr></thead>
        <tbody>{truth.rows.map(row=><tr key={row.inputs} data-ok={row.ok}>
          <td>{row.inputs}</td><td>{row.expected}</td><td>{row.actual}{!row.ok&&' ✕'}</td>
        </tr>)}</tbody>
      </table>
      <small>{t('根据逻辑门和连线计算，不核对标注中的公式。','Calculated from gates and wiring. Formulas in labels are ignored.')}</small>
    </details>}
    {(issues.length>0||repeated)&&<div className="draw-issues" role="status">
      {issues.map((issue,i)=><p key={i} className={missingLabels&&i===issues.length-1?'draw-check':undefined}>{issue}</p>)}
      {first&&<p>{t('输入','Input')} {first.inputs} {t('时，应为','expected')} {first.expected}{t('，实际为',', got')} {first.actual}{t('。','.')}</p>}
      {repeated&&<p>{t('原图中已有这些名称的节点。添加会保留原图，再放入一份。','Some node names already exist. Adding will keep both copies.')}</p>}
      {first&&<label className="draw-reference">
        <input type="checkbox" disabled={pending} checked={confirmed} onChange={e=>confirm(e.target.checked)}/>
        {t('我已核对差异，仍要添加','I reviewed the differences. Add anyway.')}
      </label>}
    </div>}
  </>
}

function DrawingDialog({anchor,doc,title,onApply,disabled,close,initial}){
  useLanguage()
  const panel=useRef(null),field=useRef(null),request=useRef(null)
  const [input,write]=useState(initial)
  const [share,reference]=useState(false)
  const [pending,wait]=useState(false)
  const [config,configure]=useState('')
  const [choice,choose]=useState(null)
  const [error,warn]=useState('')
  const [preview,show]=useState(null)
  const [previous,remember]=useState(null)
  const [large,enlarge]=useState(false)
  const [confirmed,confirm]=useState(false)
  const shortcuts=useShortcuts()
  const kind=diagramKind(doc),mode=modes[kind]
  const {drawingStandards}=useSettings()
  const defaults=standardFor(kind,drawingStandards)
  const standard=choice?.base===defaults.template?{...defaults,template:choice.id}:defaults
  const sample=templateFor(kind,input,standard)
  const local=preview?.template
  const choices=diagramTemplates[kind]
  const examples=sample&&!choices.slice(0,2).includes(sample)?[choices[0],sample]:choices.slice(0,2)
  const context=useMemo(()=>diagramContext(doc),[doc])
  const stale=preview&&preview.base!==doc
  const needsCheck=preview?.review.failed.length>0&&!confirmed
  const canRepair=!local&&!stale&&preview?.review.issues.length>0
  const circuitHint=kind==='board'&&/加器|半减器|选择器|电路图|逻辑门|half[ -]?adder|full[ -]?adder/i.test(input||title)
  const fallback=canRepair&&preview.review.truth?.name===sample?.label&&preview.review.failed.length>0
  const canSend=!disabled&&!pending&&!!input.trim()
  const canShare=context.nodes.length>0

  useLayoutEffect(()=>{
    const el=panel.current,button=anchor.current
    function place(){
      const box=button.getBoundingClientRect()
      el.style.left=Math.max(12,Math.min(box.right,innerWidth-12)-el.offsetWidth)+'px'
      el.style.top=Math.max(12,Math.min(box.top,innerHeight-12-el.offsetHeight))+'px'
    }
    el.showModal()
    place()
    const observer=new ResizeObserver(place)
    observer.observe(el)
    window.addEventListener('resize',place)
    return ()=>{
      observer.disconnect()
      window.removeEventListener('resize',place)
      request.current?.abort()
      el.close()
    }
  },[anchor])
  useLayoutEffect(()=>{
    if(!config&&!local)field.current?.focus({preventScroll:true})
    else panel.current.scrollTop=0
  },[config,local])

  function reset(){
    warn('')
    show(null)
    remember(null)
    confirm(false)
    enlarge(false)
  }
  function switchVersion(){
    if(!previous||pending||stale)return
    warn('')
    confirm(false)
    remember(preview)
    show(previous)
  }
  function previewTemplate(){
    if(!sample||pending)return
    try{
      const drawing=buildDrawing(doc,JSON.stringify(sample.plan),false,standard)
      warn('')
      confirm(false)
      remember(preview)
      show({...drawing,base:doc,template:sample,review:reviewDrawing(drawing,sample.label),version:(preview?.version||0)+1})
    }catch(err){warn(err.message)}
  }
  function back(){
    if(config)configure('')
    else if(local&&previous)switchVersion()
    else if(local)reset()
    else close()
  }
  function cancel(){
    request.current?.abort()
    request.current=null
    wait(false)
  }
  async function generate(repair=false){
    if(!canSend||request.current||panel.current.querySelector('.model-picker select:disabled'))return
    const controller=new AbortController()
    request.current=controller
    warn('')
    wait(true)
    try{
      const include=share&&canShare
      const messages=repair&&canRepair?correctionMessages(doc,input,include,standard,preview):drawingMessages(doc,input,include,standard)
      const reply=await chat(loadSettings(),messages,{signal:controller.signal})
      if(controller.signal.aborted)return
      const drawing=buildDrawing(doc,reply,include,standard)
      const review=reviewDrawing(drawing,input,include)
      remember(stale?null:preview)
      confirm(false)
      show({...drawing,base:doc,review,version:(preview?.version||0)+1})
    }catch(err){
      if(!controller.signal.aborted)warn((err.message||t('绘图失败，请检查模型设置后重试。','Drawing failed. Check AI Models and try again.'))+(preview&&!stale?t(' 已保留上次预览。',' Previous preview kept.'):''))
    }finally{
      if(request.current===controller){
        request.current=null
        wait(false)
      }
    }
  }
  function keys(e){
    if(e.nativeEvent.isComposing||e.keyCode===229)return
    const key=fromEvent(e)
    if(key&&key===shortcuts.send){
      e.preventDefault()
      if(!e.repeat)generate()
    }else if(key&&key===shortcuts.chatBreak&&e.key!=='Enter'&&!pending){
      e.preventDefault()
      const el=e.currentTarget
      el.setRangeText('\n',el.selectionStart,el.selectionEnd,'end')
      write(el.value)
      reset()
    }
  }
  function apply(){
    if(!preview||pending||needsCheck)return
    if(stale||disabled||!onApply(preview.doc,preview.base)){
      warn(t('当前画布暂时无法写入，请稍后再试。','This canvas is temporarily unavailable for editing. Try again later.'))
      return
    }
    const stage=anchor.current.parentElement
    close()
    queueMicrotask(()=>{
      if(!stage.isConnected||document.querySelector('.diagram-ai-dialog[open]'))return
      const target=stage.querySelector(':scope > .logic-editor')||stage
      target.focus({preventScroll:true})
    })
  }
  return <dialog ref={panel} aria-label={t('AI 绘图','AI Drawing')} className="diagram-ai-dialog" data-config={!!config} data-large={large&&!config}
    onPointerDown={stop} onPointerUp={stop} onPointerMove={stop} onContextMenu={stop}
    onClick={stop} onDoubleClick={stop} onWheel={stop} onKeyDown={stop} onKeyUp={stop} onPaste={stop}
    onCancel={e=>{e.preventDefault();stop(e);back()}}>
    {config==='model'?<ModelSettings inline done={()=>configure('')} cancel={()=>configure('')}/>:
     config==='standards'?<div className="draw-settings">
       <header><button type="button" onClick={()=>configure('')} aria-label={t('返回绘图','Back to drawing')}><Icon name="chevronLeft" size={16}/></button>
         <strong>{t('绘图标准','Drawing Standards')}</strong></header>
       <DrawingStandards initialKind={kind} done={()=>configure('')}/>
     </div>:<div className="draw-body">
      <header>
        <strong>{local?t('模板预览','Template preview'):t('AI 绘图','AI Drawing')}</strong>
        <span title={title}>{mode.name}{title&&title!==mode.name?' · '+title:''}</span>
        {!pending&&!preview&&<button type="button" className="draw-standards" onClick={()=>configure('standards')}>
          <Icon name="sliders" size={14}/>{t('绘图标准','Drawing Standards')}
        </button>}
        {preview&&!stale&&<>
          {previous&&!local&&<button type="button" disabled={pending} onClick={switchVersion}>{previous.version<preview.version?t('上一版','Previous'):t('下一版','Next')}</button>}
          <button type="button" onClick={()=>enlarge(!large)}>{large?t('缩小预览','Zoom out'):t('放大预览','Zoom in')}</button>
        </>}
        <button type="button" aria-label={t('关闭绘图','Close drawing window')} onClick={close}><Icon name="close" size={16}/></button>
      </header>
      {local?<div className="draw-template-summary">
        <strong>{local.label}</strong><span>{t('本地模板','Local template')}</span><p>{local.description}</p>
      </div>:<>
        <textarea ref={field} rows={preview?2:3} aria-label={t('绘图要求','Instructions')} placeholder={mode.placeholder}
          value={input} maxLength={4000} readOnly={pending} onKeyDown={keys}
          onChange={e=>{write(e.target.value);reset()}}/>
        {!preview&&!pending&&<>
          {circuitHint&&<div className="draw-mode-hint">{t('当前是无限画布，生成的是卡片。要用逻辑门和真值表，请在笔记的「插入 → 逻辑图」中选「电路图」。','An infinite canvas uses cards. For logic gates and truth tables, choose Insert → Diagram → Circuit in a note.')}</div>}
          <div className="draw-examples" role="group" aria-label={t('填入示例要求','Use example')}>
            {examples.map(t=><button type="button" key={t.id} title={t.prompt} onClick={()=>{
              reset();write(t.prompt);field.current.focus()
            }}>{t.label}</button>)}
            {canShare&&<button type="button" onClick={()=>{
              reset();reference(true);write(t('参考现有内容，补充缺少的','Refer to the current diagram and add missing ')+(kind==='circuit'?t('逻辑门和信号线。','gates and wires.'):t('关键步骤和连线。','steps and connections.')));field.current.focus()
            }}>{t('补全本图','Complete diagram')}</button>}
          </div>
          <TemplatePicker kind={kind} sample={sample} standard={standard}
            onSelect={value=>{choose({id:value,base:defaults.template});reset()}} onPreview={previewTemplate}/>
        </>}
        {canShare&&<label className="draw-reference">
          <input type="checkbox" disabled={pending} checked={share} onChange={e=>{reset();reference(e.target.checked)}}/>
          {t('参考本图','Use diagram')} <span>{share?t('将发送','Sending'):t('可发送','Available')} {context.nodes.length} {t('个节点的文字和','node labels and')} {context.edges.length} {t('条连线','connections')}</span>
        </label>}
      </>}
      {pending&&<div className="draw-status" role="status">{t('正在生成预览…','Generating preview…')}</div>}
      {preview&&!stale&&<>
        <DiagramPreview doc={preview.doc} added={preview.added} large={large}/>
        <div className="draw-info" role="status">
          {t('新增','Add')} {preview.added.nodes.length} {t('个节点、',' nodes, ')}{preview.added.edges.length} {t('条连线','connections')}
          {preview.summary&&<div>{preview.summary}</div>}
        </div>
        <DrawingReview key={preview.version||'local'} review={preview.review} missingLabels={preview.missingLabels}
          confirmed={confirmed} confirm={confirm} pending={pending}/>
        {canRepair&&!pending&&<div className="draw-repair">
          {fallback?<button type="button" className="draw-fallback" title={t('在本机预览，不会请求模型','Local preview, no model request')} onClick={previewTemplate}>{t('对照','Compare ')}{sample.label}{t('模板',' template')}</button>:<span>{t('发送本次预览和检查结果','Send this preview and check results')}</span>}
          <button type="button" title={t('把本次预览和检查结果发给模型','Share this preview and check results with the model')} disabled={!canSend} onClick={()=>generate(true)}>{t('让 AI 修正','Ask AI to fix')}</button>
        </div>}
        {preview.added.edges.length>0&&<WireDetails drawing={preview} kind={kind}/>}
      </>}
      {(stale||error)&&<div role="alert">{stale?t('这张图已发生变化，请重新生成预览。','This diagram changed. Generate a new preview.'):error}</div>}
      <footer>
        {local?<><button type="button" onClick={back}>{previous?t('返回 AI 预览','Back to AI preview'):t('返回','Back')}</button>
          {!input.trim()&&<button type="button" onClick={()=>{write(local.prompt);reset()}}>{t('填入示例要求','Use example')}</button>}
        </>:<>
          <ModelPicker disabled={pending} onManage={()=>configure('model')}/>
          {pending?<button type="button" onClick={cancel}>{t('停止生成','Stop')}</button>:
            <button type="button" className={preview&&!stale?'':'draw-primary'} disabled={!canSend}
              title={hint('send')||undefined} onClick={()=>generate()}>{preview||error?t('重新生成','Regenerate'):t('生成预览','Generate preview')}</button>}
        </>}
        {preview&&!stale&&<button type="button" className="draw-primary" disabled={disabled||pending||needsCheck} onClick={apply}>{t('添加到本图','Add to diagram')}</button>}
      </footer>
    </div>}
  </dialog>
}

export default function DiagramAI({ref,...props}){
  const anchor=useRef(null)
  const [initial,setInitial]=useState(null)
  const open=initial!==null
  useImperativeHandle(ref,()=>({open(text=''){
    if(!props.disabled)setInitial(text.slice(0,4000))
  }}),[props.disabled])
  return <>
    <DrawingButton ref={anchor} title={props.title} disabled={props.disabled} expanded={open} onOpen={()=>setInitial('')}/>
    {open&&createPortal(<DrawingDialog {...props} initial={initial} anchor={anchor} close={()=>setInitial(null)}/>,document.body)}
  </>
}
