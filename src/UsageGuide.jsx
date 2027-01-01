import {useRef,useState} from 'react'
import {t,useLanguage} from './i18n.js'
import Icon from './Icons'
import {useShortcuts,keyLabel} from './shortcuts'
import {byId} from './shortcutKeys.js'
import {guideGroups,findTopics,guideName} from './guideTopics.js'
import GuidePicture from './GuidePicture'
import './UsageGuide.css'

function GuideItem({topic,bindings,jump,initiallyOpen}){
  const [expanded,toggle]=useState(initiallyOpen)
  const {id,title,summary,steps,icon,example,keys,panel}=topic
  function flip(event){
    const button=event.currentTarget
    toggle(!expanded)
    if(!expanded)requestAnimationFrame(()=>{
      if(button.isConnected)button.scrollIntoView({block:'start',inline:'nearest'})
    })
  }
  return <article className="guide-item" data-topic={id}>
    <button className="guide-toggle" aria-expanded={expanded} aria-controls={'guide-'+id} onClick={flip}>
      <span className="guide-icon"><Icon name={icon} size={17}/></span>
      <span><strong>{title}</strong><small>{summary}</small></span>
      <Icon name={expanded?'chevronDown':'chevronRight'} size={15}/>
    </button>
    <div id={'guide-'+id} className="guide-details" hidden={!expanded}>
      {expanded&&<GuidePicture topic={topic} bindings={bindings}/>}
      <ol>{steps.map(step=><li key={step}>{step}</li>)}</ol>
      {example&&<pre>{example}</pre>}
      {keys&&<div className="guide-keys">
        <small>{t('当前快捷键 · 点按可修改','Current shortcuts · Click to edit')}</small>
        {keys.map(key=>{
          const label=byId.get(key).label
          return <button key={key} title={t('修改「'+label+'」的快捷键','Edit shortcut for '+label)} onClick={()=>jump('快捷键',label)}>
            {label}<kbd>{keyLabel(bindings[key])||t('未设置','Unassigned')}</kbd>
          </button>
        })}
      </div>}
      {panel&&<button className="guide-link" onClick={()=>jump(panel)}>{t('前往','Go to ')}{guideName(panel)}<Icon name="arrowRight" size={14}/></button>}
    </div>
  </article>
}

export default function UsageGuide({jump,done}){
  useLanguage()
  const bindings=useShortcuts()
  const [query,search]=useState('')
  const [group,choose]=useState('全部')
  const input=useRef(null)
  const results=findTopics(query,group,bindings)
  return <>
    <div className="guide-pane">
      <label className="guide-search"><Icon name="search" size={16}/>
        <input type="search" autoFocus ref={input} value={query} aria-label={t('搜索使用指南','Search the guide')}
          placeholder={t('搜索功能或问题，如「收件箱」「代码块」「保存失败」','Search for inbox, code blocks, save failed…')} spellCheck={false}
          onChange={e=>search(e.target.value)}/>
      </label>
      <div className="guide-groups" role="group" aria-label={t('按主题筛选','Filter by topic')}>
        {guideGroups.map(name=><button key={name} aria-pressed={name===group} onClick={()=>choose(name)}>{guideName(name)}</button>)}
      </div>
      <div className="guide-list" key={group+'-'+query.trim()} role="region" aria-label={t('使用指南文章','Guide articles')}>
        {results.map(topic=><GuideItem key={topic.id} topic={topic} jump={jump} bindings={bindings} initiallyOpen={results.length===1||(!query.trim()&&topic.id==='tools')}/>)}
        {!results.length&&<div className="guide-empty">
          <Icon name="search" size={25}/>{t('没有匹配的指南','No matching articles')}
          <button className="guide-link" onClick={()=>{search('');choose('全部');input.current.focus()}}>{t('查看全部主题','Show all topics')}</button>
        </div>}
      </div>
    </div>
    <footer className="guide-footer"><span role="status">{guideName(group)} · {results.length}{t(' 篇指南',results.length===1?' article':' articles')}</span>
      <button className="studio-done" onClick={done}>{t('完成','Done')}</button>
    </footer>
  </>
}
