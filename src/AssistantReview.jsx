import {t,useLanguage} from './i18n.js'
import {memo, useEffect, useRef, useState} from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import Icon from './Icons'
import {makeChange, planText, reverseChange, sourceCurrent} from './ai/assistant'
import {colorOf} from './canvas'

function Link({href, children, openLink}) {
  if (!/^https?:\/\//i.test(href || '')) return children
  return <button type="button" className="ai-link" title={href} onClick={()=>openLink?.(href)}>{children}</button>
}

const Prose = memo(function Prose({reply,openLink}) {
  return <div className="ai-prose markdown">
    <ReactMarkdown remarkPlugins={[remarkGfm]} components={{
      a:props=><Link {...props} openLink={openLink}/>,
      img:({alt})=><span>{alt || t('图片','Image')}</span>,
    }}>{reply}</ReactMarkdown>
  </div>
})

function Plan({plan, source}) {
  const cards = [...(source?.rows || []), ...plan.nodes]
  const names = new Map(cards.map(n=>[n.id,n.title || n.text?.slice(0,25) || n.id]))
  return <>
    <span>{t('新增','Add')} {plan.nodes.length} {t('张','')}{plan.tasks?t('任务卡片','task cards'):t('卡片','cards')}{t('、',', ')}{plan.edges.length} {t('条连线，保留已有内容。','connections. Existing content will be kept.')}</span>
    {plan.missingLabels>0&&<span>{t('有','')} {plan.missingLabels} {t('条连线缺少标注，可以添加后补充。',' connections have no label. You can add labels later.')}</span>}
    {plan.nodes.map(n=><div className="ai-card-preview" key={n.id} style={{borderLeftColor:colorOf(n.color)}}>
      {n.title && <strong>{n.title}</strong>}
      <p>{n.text}</p>
    </div>)}
    {!!plan.edges.length && <div className="ai-edge-preview">
      {plan.edges.map((e,i)=><p key={i}>{names.get(e.from)} → {names.get(e.to)} {e.label && '· '+e.label}</p>)}
    </div>}
  </>
}

export default function AssistantReview({turn, doc, title, noteRef, openLink, onApply, onUndo, update}) {
  useLanguage()
  const {reply, plan, source, applied} = turn
  const range = source?.range
  const [review,setReview] = useState(null)
  const [error,setError] = useState('')
  const [copied,setCopied] = useState(false)
  const preview = useRef(null)
  const writable = Number.isInteger(range?.from)
  const changed = t('内容已变化，请重新核对。你也可以复制回复。','Content changed. Review the changes again or copy the reply.')
  useEffect(()=>{
    if (review) preview.current?.scrollIntoView({block:'nearest'})
  },[review])
  useEffect(()=>{
    if (!copied) return
    const timer = setTimeout(()=>setCopied(false),1800)
    return ()=>clearTimeout(timer)
  },[copied])

  async function copy() {
    const value = plan ? planText(plan,source) : reply
    setError('')
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
    } catch {
      const field=document.createElement('textarea')
      field.value=value
      field.style.cssText='position:fixed;opacity:0;left:0;top:0'
      document.body.appendChild(field)
      field.select()
      try {
        if (!document.execCommand('copy')) throw new Error()
        setCopied(true)
      } catch { setError(t('无法访问剪贴板，请选中文字后复制。','Clipboard unavailable. Select and copy the text manually.')) }
      finally { field.remove() }
    }
  }

  function begin(replace = false) {
    setError('')
    if (doc) {
      if (plan && turn.board !== doc) return setError(changed)
      const card = {id:'reply', title:'', text:reply}
      setReview({name:title, before:doc, plan:plan || {nodes:[card], edges:[]}})
      return
    }
    const note = noteRef?.current?.assistantNote()
    if (!note || !sourceCurrent(source,note)) return setError(changed)
    const change = makeChange(note,reply,replace ? range : null)
    if (!change) return setError(t('原文相同或选区不可用，未做修改。','No changes made. The text is identical or the selection is unavailable.'))
    setReview(change)
  }

  function apply() {
    setReview(null)
    const {before,plan} = review
    if (plan) {
      if (title !== review.name) return setError(changed)
      const after = onApply(plan,before)
      if (!after) return setError(changed)
      update({applied:{before,after,label:t('已新增 ','Added ')+plan.nodes.length+t(' 张卡片',' cards')}})
    } else {
      if (!noteRef?.current?.assistantApply(review)) return setError(changed)
      update({applied:{change:review,label:review.from===review.to?t('已追加到文末','Appended to note'):t('已替换选区','Selection replaced')}})
    }
    setError('')
  }
  function undo() {
    const ok = applied.change ? noteRef?.current?.assistantApply(reverseChange(applied.change)) :
      onUndo(applied.before,applied.after)
    if (!ok) return setError(t('内容已变更或暂不可编辑。为保留其他修改，未执行撤销。','Unable to undo safely. Content changed or is temporarily locked.'))
    update({applied:null})
    setError('')
  }

  return <div className="ai-reply">
    <Prose reply={reply} openLink={openLink}/>
    {turn.invalid && <p className="ai-tip">{t('未生成有效的白板方案，可以重新生成或修改要求。','No valid whiteboard layout. Regenerate or adjust the instructions.')}</p>}
    {!review && <div className="ai-reply-actions">
      <button type="button" onClick={copy}><Icon name={copied?'check':'copy'} size={14}/>{copied?t('已复制','Copied'):t('复制','Copy')}</button>
      {!applied && !turn.invalid && <>
        {doc && <button type="button" onClick={()=>begin()}><Icon name={plan?'board':'cardPlus'} size={14}/>{plan?t('预览方案','Preview'):t('新建卡片','New card')}</button>}
        {turn.note && <button type="button" onClick={()=>begin()}><Icon name="addNote" size={14}/>{t('追加到文末','Append to note')}</button>}
        {writable && <button type="button" onClick={()=>begin(true)}><Icon name="flip" size={14}/>{t('替换选区','Replace selection')}</button>}
      </>}
      {applied && <><span>{applied.label}</span><button type="button" onClick={undo}><Icon name="undo" size={14}/>{t('撤销','Undo')}</button></>}
    </div>}
    {range && !writable && !applied && <p className="ai-tip">{t('此选区仅供引用。可在源码模式选中文字后替换。','This selection is for reference only. Select text in source mode to replace it.')}</p>}
    {review && <section className="ai-review" ref={preview} aria-label={t('变更预览','Preview changes')}>
      <strong>{review.plan?t('添加到白板','Add to board'):review.from===review.to?t('追加到文末','Append to note'):t('替换选区','Replace selection')} · {review.name}</strong>
      <div className="ai-review-body">
        {review.plan ? <Plan plan={review.plan} source={source}/> : <>
          {review.from!==review.to && <><span>{t('原文','Original text')}</span><pre>{review.before.slice(review.from,review.to)}</pre></>}
          <span>{t('将写入的 Markdown','Markdown to insert')}</span>
          <pre>{review.insert}</pre>
        </>}
      </div>
      <div>
        <button type="button" onClick={()=>setReview(null)}>{t('取消','Cancel')}</button>
        <button type="button" className="primary" onClick={apply}>{review.plan?t('确认添加','Add'):t('确认写入','Apply changes')}</button>
      </div>
    </section>}
    {error && <p className="ai-problem" role="alert">{error}</p>}
  </div>
}

