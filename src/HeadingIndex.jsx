import {t as loc,useLanguage} from './i18n.js'
import {useDeferredValue,useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import Icon from './Icons'
import {NavSearch} from './Sidebar'
import {recall,remember} from './readingPosition'
import {blocks} from './mogeText'
import {inputText} from './writing'
import {currentSection,moveAmong,outlineTree} from './navigator'

function sourceTops(field,entries){
  // Measure all headings in one layout pass so wrapped lines and zoom are included.
  const mirror=document.createElement('div')
  const style=getComputedStyle(field)
  for(const prop of ['font','lineHeight','letterSpacing','wordSpacing','padding','tabSize','whiteSpace','overflowWrap','wordBreak']){
    mirror.style[prop]=style[prop]
  }
  Object.assign(mirror.style,{boxSizing:'border-box',width:field.clientWidth+'px',position:'fixed',left:0,top:0,visibility:'hidden',pointerEvents:'none'})
  const value=field.value
  let start=0
  const anchors=entries.map(h=>{
    const span=document.createElement('span')
    mirror.append(value.slice(start,h.position),span)
    start=h.position
    return span
  })
  mirror.append(value.slice(start))
  document.body.append(mirror)
  const tops=anchors.map(el=>el.offsetTop)
  mirror.remove()
  return tops
}

export function SourceIndex({host,pane,text,fileKey}){
  const draft=useDeferredValue(text)
  const headings=useMemo(()=>blocks(inputText(draft)).filter(b=>b.level).map((b,i)=>({
    key:'h'+i,level:b.level,label:b.title,position:b.start
  })),[draft])
  return <HeadingIndex host={host} fileKey={fileKey} entries={headings} root={pane} source/>
}

export function HeadingIndex({host,fileKey,entries,root,source=false,activeKey,getTargets,jump}){
  useLanguage()
  const [query,search]=useState('')
  const [folded,setFolded]=useState(()=>new Set(recall(fileKey).foldedTitles||[]))
  const [current,setCurrent]=useState(null)
  const list=useRef(null),input=useRef(null),monitor=useRef(null)
  const searching=!!query.trim()
  const tree=useMemo(()=>outlineTree(entries,query),[entries,query])
  const title=fileKey.split('/').at(-1)
  const selected=tree.all.find(item=>item.key===current)
  const signature=JSON.stringify(entries.map(h=>[h.key,h.level,h.label,h.position]))
  const props=useRef(null),picked=useRef(null)
  useLayoutEffect(()=>{props.current={entries,getTargets,jump}})
  useEffect(()=>{
    const container=root.current
    const pane=source?container?.querySelector('.markdown-source'):container?.closest('.markdown-workspace')
    if(!pane)return
    let frame,tops=[]
    const editing=props.current.entries.findIndex(h=>h.key===activeKey)
    function measure(){
      const {entries,getTargets}=props.current
      if(!entries.length){tops=[];return}
      if(source)tops=sourceTops(pane,entries)
      else {
        const offset=pane.scrollTop-pane.getBoundingClientRect().top
        tops=getTargets().map(el=>el?el.getBoundingClientRect().top+offset:Infinity)
      }
    }
    function follow(){
      const {entries}=props.current
      const lock=picked.current
      if(lock&&Math.abs(lock.top-pane.scrollTop)<2&&entries[lock.index]?.key===lock.key&&
         (activeKey==null||activeKey===lock.key))return
      picked.current=null
      if(editing>=0&&tops[editing]>=pane.scrollTop-12&&tops[editing]<pane.scrollTop+pane.clientHeight){
        setCurrent(activeKey)
        return
      }
      const end=pane.scrollTop>0&&pane.scrollHeight-pane.clientHeight-pane.scrollTop<2
      const i=end?entries.length-1:currentSection(tops,pane.scrollTop+Math.min(92,pane.clientHeight*.19))
      const next=entries[i]?.key
      if(next!=null)setCurrent(next)
    }
    function schedule(){
      cancelAnimationFrame(frame)
      frame=requestAnimationFrame(()=>{measure();follow()})
    }
    measure()
    frame=requestAnimationFrame(follow)
    monitor.current={
      select(entry){
        const i=props.current.entries.findIndex(h=>h.key===entry.key)
        if(i<0)return
        measure()
        if(source){
          pane.focus({preventScroll:true})
          pane.setSelectionRange(entry.position,entry.position)
        }else if(props.current.jump)props.current.jump(entry)
        else if(pane.contains(document.activeElement)&&entry.key!==activeKey)document.activeElement.blur()
        if(Number.isFinite(tops[i]))pane.scrollTop=Math.max(0,tops[i]-22)
        picked.current={top:pane.scrollTop,index:i,key:entry.key}
        setCurrent(entry.key)
      }
    }
    const resize=new ResizeObserver(schedule)
    resize.observe(pane)
    if(!source)resize.observe(container)
    pane.addEventListener('scroll',follow,{passive:true})
    return ()=>{
      cancelAnimationFrame(frame)
      resize.disconnect()
      pane.removeEventListener('scroll',follow)
      monitor.current=null
    }
  },[root,signature,source,activeKey])
  useLayoutEffect(()=>{
    const box=list.current
    if(!box||searching||box.contains(document.activeElement))return
    const mark=box.querySelector('[aria-current=location],.contains-current')
    if(!mark)return
    const row=mark.getBoundingClientRect(),area=box.getBoundingClientRect()
    if(row.top<area.top||row.bottom>area.bottom)box.scrollTop+=row.top-area.top-(area.height-row.height)/2
  },[current,searching,folded])
  function fold(next){
    setFolded(next)
    remember(fileKey,{foldedTitles:[...next]})
  }
  function toggle(key){
    const next=new Set(folded)
    if(next.has(key))next.delete(key)
    else next.add(key)
    fold(next)
  }
  function activate(item){
    if(!item)return
    monitor.current?.select(item)
  }
  function keydown(e,item,branch,open){
    if(moveAmong(e,list.current,'.branch-label'))return
    if(e.key!=='ArrowLeft'&&e.key!=='ArrowRight')return
    e.preventDefault()
    e.stopPropagation()
    const left=e.key==='ArrowLeft'
    if(branch&&!searching&&left===open){toggle(item.key);return}
    const target=left?item.parentKey:item.children[0]?.key
    if(target!=null)list.current.querySelector('[data-key="'+target+'"] .branch-label')?.focus()
  }
  const path=new Set()
  const byKey=new Map(tree.all.map(h=>[h.key,h]))
  for(let item=selected;item;item=byKey.get(item.parentKey))path.add(item.key)
  function rows(items){
    return <ul>{items.map(item=>{
      const branch=item.children.length>0
      const open=branch&&(searching||!folded.has(item.key))
      const label=item.label||loc('未命名标题','Untitled heading')
      const active=item.key===current
      return <li key={item.key} data-key={item.key}>
        <div className={'index-row'+(active?' active':!open&&path.has(item.key)?' contains-current':'')}
          style={{'--nest':item.depth}} onMouseDown={e=>e.preventDefault()}>
          {branch&&!searching?<button className="index-caret" aria-expanded={open} aria-label={(open?loc('折叠','Collapse '):loc('展开','Expand '))+label}
            onClick={()=>toggle(item.key)}><Icon name="chevronRight" size={13}/></button>:<i/>}
          <button className="branch-label" aria-current={active?'location':undefined} title={label}
            data-level={item.level} aria-label={loc(item.level+' 级标题 ','Heading '+item.level+' ')+label}
            onKeyDown={e=>keydown(e,item,branch,open)} onClick={()=>activate(item)}>
            <small aria-hidden="true">H{item.level}</small><span>{label}</span>
          </button>
        </div>
        {open&&rows(item.children)}
      </li>
    })}</ul>
  }
  const allClosed=tree.parents.length>0&&tree.parents.every(key=>folded.has(key))
  const foldLabel=allClosed?loc('展开全部标题','Expand all headings'):loc('折叠全部标题','Collapse all headings')
  return createPortal(<nav className="outline-panel" aria-label={loc("文档大纲",'Outline')}>
    <NavSearch label={loc("搜索标题",'Search headings')} inputRef={input} value={query} change={search}
      enter={()=>activate(tree.all.find(item=>item.match))}/>
    <div className="index-header">
      <strong title={title}>{title.replace(/\.md(?:arkdown)?$/i,'')}</strong><small>{entries.length}</small>
      <button className="tree-icon" title={foldLabel} aria-label={foldLabel} disabled={!tree.parents.length||searching}
        onClick={()=>fold(new Set(allClosed?[]:tree.parents))}><Icon name={allClosed?'expandAll':'collapseAll'} size={15}/></button>
    </div>
    <div ref={list} className="branch-scroll">
      {tree.roots.length?rows(tree.roots):<div className="index-empty"><Icon name="chapterTree" size={26}/>
        {entries.length?<p>{loc('没有匹配的标题','No matching headings')}</p>:<><strong>{loc('暂无标题','No headings yet')}</strong><p>{loc('输入「# 」和标题文字，','Type “# ” and a title')}<br/>{loc('即可在这里查看大纲。','to see the outline here.')}</p></>}
      </div>}
    </div>
  </nav>,host)
}
