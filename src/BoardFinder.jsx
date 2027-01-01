import {t,useLanguage} from './i18n.js'
import {titleWithKey} from './shortcuts'
import {useMemo,useState,useRef,useEffect} from 'react'
import Icon from './Icons'
import {searchBoard} from './boardStudio'
import {recall,remember} from './readingPosition'
import './BoardFinder.css'

export default function BoardFinder({nodes,edges,visit,view,viewKey,restore,stage,inline=false,versions}){
  const [open,setOpen]=useState(false)
  const [query,type]=useState('')
  const [index,choose]=useState(0)
  const [limit,expand]=useState(60)
  const [views,save]=useState(()=>recall(viewKey).places||[])
  const [name,rename]=useState('')
  const host=useRef(null)
  useLanguage()
  const unnamed=t("未命名卡片", "Untitled card")
  const hits=useMemo(()=>open?searchBoard(nodes,edges,query,unnamed):[],[open,query,nodes,edges,unnamed])
  const current=Math.max(0,Math.min(hits.length-1,index))
  function record(next){save(next);remember(viewKey,{places:next})}
  function close(){setOpen(false);stage.current?.focus({preventScroll:true})}
  function go(i){if(hits[i]){close();visit(hits[i].node)}}
  useEffect(()=>{
    function keys(e){
      if(e.isComposing||!(e.metaKey||e.ctrlKey)||e.key.toLowerCase()!=='f'||e.shiftKey||e.altKey)return
      // Embedded boards live below a contenteditable ancestor but are not themselves text fields.
      if((e.target.isContentEditable||e.target.matches?.('input,textarea'))&&!host.current?.contains(e.target))return
      if(inline?!stage.current?.closest('.ic-board')?.contains(e.target):
        (stage.current?.inert||e.target.closest('dialog,.folder-document,.ic-board,.ai-panel')))return
      e.preventDefault();e.stopPropagation()
      setOpen(true);host.current?.querySelector('input')?.select()
    }
    const outside=e=>{if(!host.current?.contains(e.target))setOpen(false)}
    window.addEventListener('keydown',keys,true)
    document.addEventListener('pointerdown',outside,true)
    return ()=>{window.removeEventListener('keydown',keys,true);document.removeEventListener('pointerdown',outside,true)}
  },[stage,inline])
  useEffect(()=>{if(open)host.current?.querySelector('[aria-selected=true]')?.scrollIntoView({block:'nearest'})},[current,open])
  return <div ref={host} className="board-finder" onPointerDown={e=>e.stopPropagation()} onDoubleClick={e=>e.stopPropagation()}
    onKeyDown={e=>{e.stopPropagation();if(e.key==='Escape'){e.preventDefault();close()}}}>
    <button type="button" title={titleWithKey(t("查找卡片与收藏视图", "Find cards and saved views"),'findBoard')} aria-label={t("查找画布", "Find on canvas")} aria-expanded={open} onClick={()=>setOpen(!open)}><Icon name="search" size={16}/></button>
    {open&&<section className="finder-panel" aria-label={t("查找画布内容", "Search canvas")} onWheel={e=>e.stopPropagation()}>
      <label><Icon name="search" size={16}/><input autoFocus type="search" placeholder={t("搜索标题、内容、连线", "Search titles, text and connections")} value={query}
        onChange={e=>{type(e.target.value);choose(0);expand(60)}} onKeyDown={e=>{
          if(e.nativeEvent.isComposing)return
          if(e.key==='Enter'){e.preventDefault();go(current)}
          if(['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();choose((current+(e.key==='ArrowDown'?1:-1)+hits.length)%(hits.length||1))}
        }}/><small>{hits.length}</small></label>
      {!query&&<div className="finder-places">
        <form onSubmit={e=>{e.preventDefault();if(!name.trim())return;record([{name:name.trim(),view},...views.filter(v=>v.name!==name.trim())].slice(0,30));rename('')}}>
          <input value={name} placeholder={t("命名当前位置", "Name this view")} maxLength={40} onChange={e=>rename(e.target.value)}/>
          <button type="submit" disabled={!name.trim()} title={t("收藏当前位置", "Save current view")}>{t("收藏", "Save view")}</button>
        </form>
        {views.map((place,i)=><div key={place.name}><button onClick={()=>{close();restore(place.view)}}><Icon name="pin" size={13}/>{place.name}</button>
          <button title={t("移除收藏", "Remove saved view")} onClick={()=>record(views.filter((_,j)=>i!==j))}>×</button></div>)}
        {versions&&<button onClick={()=>{close();versions()}}><Icon name="clock" size={14}/>{t("本机版本历史", "Local version history")}</button>}
      </div>}
      <div className="finder-results" role="listbox">
        {hits.slice(0,Math.max(limit,current+1)).map(({node,title,snippet},i)=><button key={node.id} role="option" aria-selected={current===i}
          onClick={()=>go(i)}><strong>{title}</strong>{snippet&&snippet!==title&&<small>{snippet}</small>}</button>)}
        {Math.max(limit,current+1)<hits.length&&<button onClick={()=>expand(Math.max(limit,current+1)+60)}>{t("显示更多结果", "Show more results")}</button>}
        {!hits.length&&<p>{t("没有匹配的卡片", "No matching cards")}</p>}
      </div>
    </section>}
  </div>
}
