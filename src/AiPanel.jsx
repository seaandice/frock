import {t,useLanguage} from './i18n.js'
import {createPortal} from 'react-dom'
import {useEffect, useLayoutEffect, useRef, useState} from 'react'
import {hint,titleWithKey} from './shortcuts'
import {recall,remember} from './readingPosition'
import Icon from './Icons'
import {ModelPicker} from './ModelSettings'
import AssistantReview from './AssistantReview'
import {chat} from './ai/providers'
import {loadSettings} from './ai/settings'
import {settings as studioSettings} from './studioPreferences'
import {standardFor} from './ai/drawingStandards'
import useAssistantVoice from './ai/useAssistantVoice'
import {tools, boardSource, noteSource, sourceCurrent, checkedPlan, messagesFor, recentTurns} from './ai/assistant'
import './AiPanel.css'

let sequence=0
const blank = {turns:[], input:'', task:'', source:null}
const noteTools = ['summary','explain','markdown','tasks']
const boardTools = ['map','extend','plan','draw',...noteTools]
const chooseModel = ()=>window.dispatchEvent(new Event('frock-model-settings'))
const voiceState = {get starting(){return t('正在打开麦克风…','Opening microphone…')}, get record(){return t('再次点击，停止录音并上传转写','Click again to stop and upload for transcription')}, get speech(){return t('正在聆听…','Listening…')}, get transcribe(){return t('正在转写…','Transcribing…')}}

function ToolList({items, choose, compact=false}) {
  return <div className={'ai-tools'+(compact?' compact':'')}>
    {items.map(key=>{
      const {name,hint,icon}=tools[key]
      return <button type="button" key={key} onClick={()=>choose(key)} title={hint}>
        <Icon name={icon} size={17}/><span>{name}{!compact && <small>{hint}</small>}</span>
        {!compact && <Icon name="chevronRight" size={14}/>}
      </button>
    })}
  </div>
}

function Button({label, icon, title=label, ...props}) {
  return <button type="button" aria-label={label} title={title} {...props}><Icon name={icon} size={16}/></button>
}

// Retain local drafts and replies when changing panes. Only one mounted
// session can talk to an editor. Never persist conversations inside files.
function Session({open, close, floating, toggleFloat, drag, scope, cache, settings, doc, picked, title, noteRef, ...actions}) {
  useLanguage()
  const [session,setSession] = useState(()=>cache.get(scope) || blank)
  const {turns,input,task,source} = session
  const [note,setNote] = useState(null)
  const [menu,setMenu] = useState('')
  const [error,setError] = useState('')
  const [reset,setReset] = useState(false)
  const [busy,setBusy] = useState(false)
  const request = useRef(null)
  const field = useRef(null)
  const list = useRef(null)
  const controls = useRef(null)
  const latest = turns.at(-1)
  const logic=doc?.moyuDiagram==='logic'
  const items = logic ? ['draw','extend','explain','map','plan','summary','markdown','tasks'] : doc ? boardTools : noteTools
  const modelKey = JSON.stringify([settings.provider,settings.baseUrl,settings.model])
  const historyCount = recentTurns(turns,modelKey).length
  const stale = !sourceCurrent(source,note,doc)
  const patch = values=>setSession(s=>({...s,...values}))
  const change = (id,values)=>setSession(s=>({...s,turns:s.turns.map(t=>t.id===id?{...t,...values}:t)}))
  const setInput = value=>patch({input:value})
  const {listening,toggle} = useAssistantVoice(open,settings,input,setInput,setError)

  useLayoutEffect(()=>{
    // A file switch cancels any active request. When returning, the last
    // prompt is available to retry but no source is selected automatically.
    cache.delete(scope)
    cache.set(scope,{...session, source:null, turns:turns.map(t=>t.pending?{...t,pending:false,stopped:true}:t)})
    if (cache.size>10) cache.delete(cache.keys().next().value)
  },[cache,scope,session,turns])
  useLayoutEffect(()=>()=>request.current?.abort(),[])

  useLayoutEffect(()=>{
    if (!open) return
    const update=()=>{
      const current = noteRef?.current?.assistantNote()
      setNote(old=>{
        // Blurring a rendered selection can clear the DOM range. Keep the
        // quote only while moving focus into the assistant on the same draft.
        if (old?.selection && current && !current.selection && old.key===current.key &&
          old.text===current.text && document.activeElement?.closest('.ai-panel,.ai-trigger')) return old
        return current
      })
    }
    const capture=event=>{
      if (event.target.closest?.('.folder-document')) update()
    }
    update()
    window.addEventListener('frock-assistant-note',update)
    window.addEventListener('pointerup',capture,true)
    window.addEventListener('keyup',capture,true)
    return ()=>{
      window.removeEventListener('frock-assistant-note',update)
      window.removeEventListener('pointerup',capture,true)
      window.removeEventListener('keyup',capture,true)
    }
  },[open,noteRef])

  useEffect(()=>{
    if (!menu && !reset) return
    function dismiss(e) {
      if (!controls.current?.contains(e.target) && !e.target.closest?.('.ai-source')) setMenu('')
      if (!e.target.closest?.('.ai-head,.ai-reset')) setReset(false)
    }
    window.addEventListener('pointerdown',dismiss,true)
    return ()=>window.removeEventListener('pointerdown',dismiss,true)
  },[menu,reset])
  useLayoutEffect(()=>{
    const el = list.current
    if (!el) return
    if (latest?.reply) {
      const reply = el.lastElementChild?.querySelector('.ai-reply')
      if (reply) el.scrollTop = el.scrollTop+reply.getBoundingClientRect().top-el.getBoundingClientRect().top-32
    } else el.scrollTop = el.scrollHeight
  },[open,latest?.id,latest?.reply,busy])
  useLayoutEffect(()=>{
    const el = field.current
    if (!el) return
    el.style.height='auto'
    el.style.height=el.scrollHeight+'px'
  },[open,input])

  function attach(value) {
    patch({source:value})
    setMenu('')
    setError('')
    field.current?.focus()
  }
  function choose(task) {
    if(logic&&task==='draw'){
      setMenu('')
      actions.openDrawing(input)
      return
    }
    const selected = doc ? boardSource(doc,picked) : noteSource(note,'selection')
    const quote = stale ? selected : source || selected
    patch({task, source:quote})
    setMenu(!quote && !input.trim() && (note?.text.trim() || doc?.nodes.length) ? 'source' : '')
    setError('')
    field.current?.focus()
  }
  function stop() {
    if (!request.current) return
    request.current.abort()
    request.current=null
    change(latest.id,{pending:false,stopped:true})
    setBusy(false)
  }

  async function send(retry=null) {
    if (busy || request.current || listening) return
    const question=(retry ? retry.question : input).trim()
    const selected=retry ? retry.source : source
    const action=retry ? retry.task : task
    if (!question && (!selected || !action)) return
    const current=noteRef?.current?.assistantNote()
    if (!sourceCurrent(selected,current,doc)) {
      setError(t('引用的内容已变化，请重新选择引用后发送。','The reference changed. Select it again before sending.'))
      return
    }
    if (retry && selected && retry.modelKey!==modelKey) {
      if (input || task || source) return setError(t('模型已切换。请先处理当前草稿，再重试原问题。','Model changed. Review the current draft before retrying.'))
      patch({input:question,task:action,source:selected})
      setError(t('模型已切换。确认引用内容后，点击发送。','Model changed. Review the references, then send.'))
      return
    }
    const id=++sequence
    const turn={id,question,task:action,source:selected,modelKey,model:settings.model,pending:true,
      caption:[tools[action]?.name,question].filter(Boolean).join(' · '),note:!!current,board:tools[action]?.draw ? doc : null}
    const controller=new AbortController()
    request.current=controller
    setBusy(true)
    setMenu('')
    setError('')
    setSession(s=>({...s,...(retry?{}:blank),turns:[...s.turns.slice(-39),turn]}))
    try {
      const history = retry ? turns.slice(0,turns.indexOf(retry)) : turns
      const standard=turn.board&&!logic?standardFor('board',studioSettings().drawingStandards):null
      const result = await chat(settings,messagesFor(turn,history,standard),{signal:controller.signal})
      if (controller.signal.aborted) return
      if (!result?.trim()) throw new Error(t('模型未返回内容。','The model returned no content.'))
      const plan = turn.board && checkedPlan(result,turn.board,selected,action)
      if(plan&&standard){
        plan.spacing=standard.spacing
        if(standard.checkLabels)plan.missingLabels=plan.edges.filter(e=>!e.label?.trim()).length
      }
      const reply = plan ? plan.summary || t('已生成 ','Proposed ')+plan.nodes.length+t(' 张卡片的方案。',' cards.') : result
      change(id,{pending:false,reply,plan,invalid:turn.board&&!plan})
    } catch (failure) {
      if (!controller.signal.aborted) change(id,{pending:false,failure:failure.message || t('请求失败，请稍后重试。','Request failed. Please try again later.')})
    } finally {
      if (controller===request.current) { request.current=null; setBusy(false) }
    }
  }

  if (!open) return null
  const selected = menu==='source' && (doc ? boardSource(doc,picked) : noteSource(note,'selection'))
  const full = menu==='source' && (doc ? boardSource(doc) : noteSource(note,'note'))
  const contextIcon = doc?'board':'note'
  const voicing = listening==='record' || listening==='speech'
  const canSend = !listening && !stale && (input.trim() || (task && source))
  const placeholder = task ? source ? t('补充要求，或直接发送…','Add instructions or send as is…') : t('选择引用，或输入要处理的内容…','Choose a reference or enter text…') : t('输入问题，或选择工具…','Ask a question or choose a tool…')
  const shortcut = [hint('send') && hint('send')+t(' 发送',' Send'),hint('chatBreak')&&hint('chatBreak')+t(' 换行',' New line')].filter(Boolean).join(' · ')
  return <>
    <header className="ai-head" onPointerDown={e=>{if (floating && !e.target.closest('button')) drag(e,'move')}}>
      <Icon name="chat" size={17}/><strong>{t('AI 助手','AI Assistant')}</strong>
      <Button label={t('新对话','New chat')} icon="plus" disabled={busy || !!listening || !turns.length} onClick={()=>setReset(v=>!v)}/>
      <Button label={floating?t('停靠到右侧','Dock on right'):t('悬浮窗口','Float window')} icon={floating?'panel':'external'} onClick={toggleFloat}/>
      <Button label={t('收起 AI 助手','Collapse AI Assistant')} title={titleWithKey(t('收起 AI 助手','Collapse AI Assistant'),'assistant')} icon={floating?'close':'chevronRight'} onClick={close}/>
    </header>
    {reset && <div className="ai-reset">
      <span>{t('清除本文件的当前对话？','Clear this file’s current chat?')}</span>
      <button type="button" onClick={()=>setReset(false)}>{t('取消','Cancel')}</button>
      <button type="button" className="primary" onClick={()=>{
        patch({turns:[]});setReset(false);setError('');field.current?.focus()
      }}>{t('新对话','New chat')}</button>
    </div>}
    <div className="ai-context-line" title={title}>
      {title && <><Icon name={contextIcon} size={14}/><span>{title}</span></>}
      <small>{historyCount?t('携带最近 ','Last ')+historyCount+t(' 轮对话',historyCount===1?' exchange':' exchanges'):t('独立对话','New context')}</small>
    </div>
    <div className="ai-messages" ref={list} role="log" aria-label={t('对话记录','Chat history')}>
      {!turns.length && <div className="ai-intro">
        <h2>{logic?t('一起绘制逻辑图','Draw a diagram together'):doc?t('一起梳理白板','Map out your board'):t('想怎么处理这段内容？','What would you like to do?')}</h2>
        <p>{logic?t('用「绘制画布」打开本图的模板和绘图标准。','Choose “Draw” to see templates and drawing standards for this diagram.'):doc?t('选中卡片或引用白板，预览后再添加。','Select cards or reference the board. Preview changes before adding them.'):note?t('选中文字或引用笔记，预览后再写入。','Select text or reference a note. Preview changes before applying them.'):t('可以直接提问，或粘贴文字使用工具。','Ask a question or paste text to use a tool.')}</p>
        <ToolList items={items.slice(0,3)} choose={choose}/>
      </div>}
      {turns.map(turn=><article key={turn.id} className="ai-turn">
        {turn.source && <details className="ai-quoted"><summary>{turn.source.label} · {turn.source.detail}</summary>
          <pre>{turn.source.text}</pre>
        </details>}
        <div className="ai-question">{turn.caption}</div>
        <div className="ai-model">{turn.model}</div>
        {turn.pending ? <div className="ai-wait" role="status"><i/>{t('正在生成…','Generating…')}</div> :
          turn.stopped ? <p className="ai-tip">{t('已停止生成','Generation stopped')}</p> :
          turn.failure ? <p className="ai-problem" role="alert">{turn.failure}</p> :
          <AssistantReview turn={turn} doc={doc} title={title} noteRef={noteRef} {...actions}
            update={values=>change(turn.id,values)}/>}
        {turn===latest && !turn.pending && !turn.applied && <div className="ai-follow">
          <button type="button" disabled={!!listening} onClick={()=>send(turn)}><Icon name="refresh" size={13}/>{turn.source?t('带原引用','With context · '):''}{turn.reply?t('重新生成','Regenerate'):t('重试','Retry')}</button>
          {!turn.reply && !input && !task && !source && <button type="button" disabled={!!listening} onClick={()=>{
            patch({input:turn.question,task:turn.task,source:turn.source});field.current?.focus()
          }}>{t('编辑问题','Edit question')}</button>}
          {turn.failure && <button type="button" onClick={chooseModel}>{t('模型设置','AI Models')}</button>}
        </div>}
      </article>)}
    </div>
    <div className="ai-bottom">
      {error && <div className="ai-problem" role="alert"><span>{error}</span><Button label={t('关闭提示','Dismiss')} icon="close" onClick={()=>setError('')}/></div>}
      <div className="ai-controls" ref={controls} onKeyDown={e=>{if (e.key==='Escape') setMenu('')}}>
        {menu && <div className="ai-menu" aria-label={menu==='tools'?t('选择工具','Choose tool'):t('引用内容','References')}>
          {menu==='tools' ? <ToolList items={items} choose={choose} compact/> :
            menu==='preview' && source ? <>
              <strong>{source.label} · {source.detail}</strong>
              <pre>{source.text}</pre>
              <button type="button" onClick={()=>setMenu('source')}>{t('更换引用','Change reference')}</button>
            </> : <>
              <strong>{t('本次发送时引用','Include with this message')}</strong>
              {[selected,full].map((item,i)=><button type="button" key={i} disabled={!item} onClick={()=>attach(item)}>
                <Icon name={i?contextIcon:'marquee'} size={15}/>
                {i ? doc?t('当前白板','Current board'):t('当前笔记','Current note') : doc?t('选中卡片','Selected cards'):t('选中文字','Selected text')}
                <small>{item?.detail || (i?t('暂无内容','No content'):t('未选择','None selected'))}</small>
              </button>)}
              {doc && <p>{t('最多引用前 60 项，每项正文取前 240 字符。','Includes up to 60 items, each limited to the first 240 characters.')}</p>}
              {source && <button type="button" onClick={()=>attach(null)}>{t('移除引用','Remove reference')}</button>}
            </>}
        </div>}
        <button type="button" aria-expanded={menu==='tools'} onClick={()=>setMenu(menu==='tools'?'':'tools')}>
          <Icon name="grid" size={14}/>{tools[task]?.name || t('工具','Tool')}<Icon name="chevronDown" size={13}/>
        </button>
        {task && <Button label={t('取消工具','Remove tool')} icon="close" onClick={()=>{patch({task:''});setMenu('')}}/>}
        {(note || doc || source) && <button type="button" aria-expanded={menu==='source'} onClick={()=>setMenu(menu==='source'?'':'source')}>
          <Icon name="plus" size={14}/>{t('引用','Attach')}
        </button>}
        {!source && <small>{doc?t('未引用白板','No board attached'):note?t('未引用笔记','No note attached'):t('未引用文件','No file attached')}</small>}
      </div>
      <div className="ai-composer">
        {source && <div className="ai-source" data-stale={stale}>
          <button type="button" onClick={()=>setMenu(menu==='preview'?'':'preview')} title={t('查看将发送的内容','Preview what will be sent')}>
            <Icon name={contextIcon} size={14}/>{source.label} · {source.detail}{stale?t('（已变化）',' (changed)'):''}
          </button>
          <Button label={t('移除引用','Remove reference')} icon="close" onClick={()=>attach(null)}/>
        </div>}
        <textarea aria-label={t('输入内容','Message')} placeholder={placeholder} title={shortcut} rows={2}
          ref={field} readOnly={!!listening} value={input} onChange={e=>setInput(e.target.value)}
          onKeyDown={e=>{
            if (e.key!=='Enter' || e.shiftKey || e.metaKey || e.ctrlKey || e.altKey || e.nativeEvent.isComposing || e.keyCode===229) return
            e.preventDefault()
            if (canSend && !e.repeat) send()
          }}/>
        {listening && <small role="status">{voiceState[listening]}</small>}
        <div className="ai-composer-actions">
          <ModelPicker/>
          <span/>
          <Button label={listening?t('停止语音输入','Stop voice input'):t('语音输入','Voice input')} icon={listening?'stop':'mic'} aria-pressed={!!listening}
            disabled={busy || (!!listening && !voicing)} onClick={toggle}/>
          {busy ? <button type="button" className="primary" onClick={stop}><Icon name="stop" size={14}/>{t('停止','Stop')}</button> :
            <button type="button" className="primary" onClick={()=>send()} title={shortcut} disabled={!canSend}>{t('发送','Send')}</button>}
        </div>
      </div>
    </div>
  </>
}


export default function AiPanel({trigger,...props}) {
  useLanguage()
  const [open,setOpen] = useState(false)
  const [cache] = useState(()=>new Map())
  const [settings,setSettings] = useState(loadSettings)
  const [box,setBox] = useState(()=>{
    const saved = recall('@assistant')
    return {floating:!!saved.floating, width:saved.width || 384, height:saved.height || 600}
  })
  const panel = useRef(null)
  const handle = useRef(null)
  useEffect(()=>{
    if (open) panel.current.querySelector('textarea')?.focus({preventScroll:true})
  },[open])
  useEffect(()=>{
    const refresh=()=>setSettings(loadSettings())
    const key=e=>{
      if (e.isComposing || e.repeat || document.querySelector('dialog[open],.modal-cover')) return
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase()==='j') {
        e.preventDefault()
        setOpen(v=>!v)
      }
    }
    window.addEventListener('frock-ai-settings',refresh)
    window.addEventListener('keydown',key)
    return ()=>{
      window.removeEventListener('frock-ai-settings',refresh)
      window.removeEventListener('keydown',key)
    }
  },[])
  useLayoutEffect(()=>{
    const parent = panel.current.parentElement
    parent.style.setProperty('--ai-width',box.width+'px')
    return ()=>parent.style.removeProperty('--ai-width')
  },[box.width])

  function drag(event, action) {
    if (event.button!==0) return
    event.preventDefault()
    const el=panel.current
    el.setPointerCapture(event.pointerId)
    const host=el.parentElement.getBoundingClientRect()
    const rect=el.getBoundingClientRect()
    handle.current={action,host,rect,x:event.clientX,y:event.clientY}
  }
  function move(e) {
    if (!handle.current || !panel.current.hasPointerCapture(e.pointerId)) return
    const {host,rect,action,x,y}=handle.current
    const left=rect.left-host.left, top=rect.top-host.top
    const dx=e.clientX-x, dy=e.clientY-y
    if (action==='move') setBox(b=>({...b,left:Math.max(0,Math.min(host.width-rect.width,left+dx)),
      top:Math.max(0,Math.min(host.height-rect.height,top+dy))}))
    else if (action==='resize') setBox(b=>({...b,left,top,
      width:Math.max(320,Math.min(host.width-left,rect.width+dx)),
      height:Math.max(350,Math.min(host.height-top,rect.height+dy))}))
    else setBox(b=>({...b,width:Math.max(320,Math.min(620,window.innerWidth*.4,rect.width-dx))}))
  }
  function save({width,height,floating}) {remember('@assistant',{width,height,floating})}
  function toggleFloat() {
    const next={...box, floating:!box.floating, top:undefined,left:undefined}
    save(next)
    setBox(next)
  }
  const label=open?t('收起 AI 助手','Collapse AI Assistant'):t('打开 AI 助手','Open AI Assistant')
  const toggle=<button type="button" className={trigger?'ai-toggle':'ai-fab'} aria-expanded={open}
    aria-label={label} title={titleWithKey(label,'assistant')} onMouseDown={e=>e.preventDefault()}
    onClick={()=>setOpen(v=>!v)}><Icon name="chat" size={17}/>{!trigger && <span>AI</span>}</button>

  return <>
    {trigger ? createPortal(toggle,trigger) : !open && toggle}
    <aside className="ai-panel ai-float" hidden={!open} aria-label={t('AI 助手','AI Assistant')}
      data-floating={box.floating} ref={panel} onPointerMove={move}
      onLostPointerCapture={()=>{if (handle.current) {save(box);handle.current=null}}}
      style={{'--ai-height':box.height+'px','--ai-left':box.left==null?undefined:box.left+'px','--ai-top':box.top==null?undefined:box.top+'px'}}>
      <Session key={props.scope} {...props} settings={settings} open={open} close={()=>setOpen(false)}
        cache={cache} floating={box.floating} toggleFloat={toggleFloat} drag={drag}/>
      {open && <div className="ai-grip" aria-hidden="true" onPointerDown={e=>drag(e, box.floating?'resize':'dock')}/>}
    </aside>
  </>
}

