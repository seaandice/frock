import {t,useLanguage} from './i18n.js'
import {titleWithKey} from './shortcuts'
import {useLayoutEffect,useMemo,useRef,useState} from 'react'
import Icon from './Icons'
import {FolderMark} from './FileIcon'
import {moveAmong} from './navigator'
import {relatedCards,searchCards} from './boardIndex'

export function SidebarTabs({value,change,root}){
  return <div className="nav-tabs" role="tablist" aria-label={t("侧边栏视图", "Sidebar view")}>
    {['files','outline'].map(key=><button key={key} id={'tab-'+key} type="button" role="tab"
      aria-selected={key===value} aria-controls={'nav-'+key} tabIndex={key===value?0:-1}
      title={key==='files'?t("文件树", "File tree"):titleWithKey(t("大纲树", "Outline tree"),'outline')}
      onMouseDown={e=>e.preventDefault()} onClick={()=>change(key)}
      onKeyDown={e=>{
        if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return
        e.preventDefault()
        e.stopPropagation()
        const next=e.key==='Home'?'files':e.key==='End'?'outline':key==='files'?'outline':'files'
        change(next)
        document.getElementById('tab-'+next)?.focus()
      }}>
      {key==='files' && root && key===value ? <FolderMark root={root}/> :
        <Icon name={key==='files'?'fileTree':'chapterTree'} size={16}/>}
      {key==='files'?t("文件", "Files"):t("大纲", "Outline")}
    </button>)}
  </div>
}

export function NavSearch({value,change,label,inputRef,disabled,enter}){
  return <div className="tree-search">
    <Icon name="search" size={15}/>
    <input ref={inputRef} value={value} placeholder={label} aria-label={label} disabled={disabled}
      spellCheck={false} autoComplete="off" onChange={e=>change(e.target.value)}
      onKeyDown={e=>{
        if(e.nativeEvent.isComposing)return
        if(e.key==='Escape'){e.preventDefault();e.stopPropagation();change('');e.currentTarget.blur()}
        if(e.key==='Enter'&&enter){e.preventDefault();enter()}
        if(e.key==='ArrowDown'){
          const row=e.target.closest('[role=tabpanel]')?.querySelector('.tree-row:not(:disabled),.branch-label')
          if(row){e.preventDefault();e.stopPropagation();row.focus()}
        }
      }}/>
    {value&&<button type="button" className="tree-clear" aria-label={t("清除搜索", "Clear search")}
      onMouseDown={e=>e.preventDefault()} onClick={()=>{change('');inputRef?.current?.focus()}}>
      <Icon name="close" size={12}/>
    </button>}
  </div>
}

const directions=()=>({
  in:['arrowStart',t("入链", "Incoming")],out:['arrowEnd',t("出链", "Outgoing")],both:['arrowBoth',t("双向", "Both ways")],none:['strokeSolid',t("相连", "Connected")]
})

function BoardLinks({byId,edges,current,visit}){
  const [open,setOpen]=useState(true)
  const [trail,setTrail]=useState([])
  const trigger=useRef(null)
  const links=useMemo(()=>relatedCards(byId,edges,current),[byId,edges,current])
  if(!links.length)return null
  const selected=byId.get(current)
  const path=trail.at(-1)===current?trail:[current]
  const previous=byId.get(path.at(-2))
  function jump(e,entry,next){
    setTrail(next)
    if(e.detail===0)trigger.current.focus({preventScroll:true})
    visit(entry.node)
  }
  return <section className="board-links" aria-label={t("关联卡片", "Related cards")}>
    <header>
      <button type="button" ref={trigger} aria-expanded={open}
        title={selected.title+' · '+links.length+t(" 张关联卡片", links.length===1?" related card":" related cards")} onClick={()=>setOpen(!open)}>
        <Icon name={open?'chevronDown':'chevronRight'} size={13}/>
        {t("关联", "Related")} <small>{links.length}</small><span>{selected.title}</span>
      </button>
      {previous&&<button type="button" title={t("返回 ", "Back ")+previous.title} aria-label={t("返回 ", "Back ")+previous.title}
        onClick={e=>jump(e,previous,path.slice(0,-1))}><Icon name="undo" size={15}/></button>}
    </header>
    {open&&<div className="board-neighbors" key={current}>
      {links.map(entry=>{
        const [icon,label]=directions()[entry.direction]
        return <button key={entry.node.id} type="button"
          title={[label,entry.title,entry.caption].filter(Boolean).join(' · ')}
          onKeyDown={e=>moveAmong(e,e.currentTarget.parentElement,'button')}
          onClick={e=>jump(e,entry,[...path.slice(-30),entry.node.id])}>
          <Icon name={icon} size={15}/><small>{label}</small><span>{entry.title}</span>
          {entry.caption&&<em>{entry.caption}</em>}
        </button>
      })}
    </div>}
  </section>
}

function Hit({parts}){
  return <>{parts[0]}<mark>{parts[1]}</mark>{parts[2]}</>
}

export function BoardIndex({title,nodes,edges=[],nameOf,current,visit}){
  const [query,setQuery]=useState('')
  const input=useRef(null),list=useRef(null),previousQuery=useRef('')
  useLanguage()
  const fallback=t("空白卡片", "Empty card")
  const entries=useMemo(()=>nodes.map(node=>({node,title:nameOf(node,fallback)})),[nodes,nameOf,fallback])
  const byId=useMemo(()=>new Map(entries.map(entry=>[entry.node.id,entry])),[entries])
  const found=useMemo(()=>searchCards(entries,query),[entries,query])
  useLayoutEffect(()=>{
    if(query.trim()&&previousQuery.current!==query)list.current.scrollTop=0
    else list.current.querySelector('[aria-current]')?.scrollIntoView({block:'nearest'})
    previousQuery.current=query
  },[current,query])
  return <nav className="outline-panel board-index" aria-label={t("画布大纲", "Canvas outline")}>
    <NavSearch label={t("搜索卡片全文", "Search card text")} value={query} change={setQuery} inputRef={input}
      enter={()=>found.length&&visit(found[0].node)}/>
    <div className="index-header">
      <Icon name="board" size={15}/><strong title={title}>{title||t("当前画布", "Current canvas")}</strong>
      <small role="status">{query.trim()?found.length+' / ':''}{nodes.length}</small>
    </div>
    <div className="branch-scroll" ref={list}>
      {found.map(({node,title,heading,snippet})=><button key={node.id} className="branch-label board-entry"
        title={snippet?title+'\n'+snippet.join(''):title}
        onKeyDown={e=>moveAmong(e,e.currentTarget.parentElement,'.branch-label')}
        aria-current={current===node.id?'location':undefined} onClick={()=>visit(node)}>
        <Icon name={node.type==='group'?'group':node.type==='link'?'globe':'note'} size={15}/>
        <span className="board-hit"><span>{heading?<Hit parts={heading}/>:title}</span>
          {snippet&&<span className="board-snippet"><Hit parts={snippet}/></span>}
        </span>
      </button>)}
      {!found.length&&<p className="tree-empty">{nodes.length?t("没有匹配的卡片", "No matching cards"):t("在画布上添加卡片后，可从这里快速定位。", "Add cards to the canvas to find them here.")}</p>}
    </div>
    <BoardLinks byId={byId} edges={edges} current={current} visit={visit}/>
  </nav>
}
