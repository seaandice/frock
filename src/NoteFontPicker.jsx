import {useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react'
import {t,useLanguage} from './i18n.js'
import Icon from './Icons'
import {filterFonts,fontChoices,localFamily,noteFontStack,renderedFonts} from './noteFonts.js'

// Keep localized names between settings sessions and only remeasure a changed catalog.
let catalogKey,availableFonts=null

export default function NoteFontPicker({value,title,change}){
  const english=useLanguage()==='en'
  const [open,toggle]=useState(false)
  const [query,search]=useState('')
  const [fonts,load]=useState(()=>availableFonts)
  const trigger=useRef(null),list=useRef(null)
  const choices=useMemo(()=>fontChoices(fonts||[],english),[fonts,english])
  const current=choices.find(option=>option.id===value)
  const family=localFamily(value)
  const visible=filterFonts(choices,query)
  const groups=[t('常用','Presets'),t('中文字体','Chinese fonts'),
    t('其他字体 · 缺少的汉字用系统字体显示','Other fonts · Missing Chinese characters use the system font')]
  const missing=fonts&&!current&&family
  useEffect(()=>{
    if(!open)return
    const host=window.webkit?.messageHandlers?.canvas
    if(!host)return
    const receive=e=>{
      if(!Array.isArray(e.detail))return
      const key=JSON.stringify(e.detail.map(f=>[f.family,f.name,f.chinese]))
      if(key!==catalogKey){
        availableFonts=renderedFonts(e.detail,document.createElement('canvas').getContext('2d'))
        catalogKey=key
      }
      load(availableFonts)
    }
    window.addEventListener('frock-note-fonts',receive)
    host.postMessage(JSON.stringify({action:'noteFonts'}))
    return ()=>window.removeEventListener('frock-note-fonts',receive)
  },[open])
  useLayoutEffect(()=>{
    if(!open)return
    list.current.scrollTop=0
    if(!query)list.current.querySelector('input:checked')?.closest('label').scrollIntoView({block:'nearest'})
  },[open,fonts,query])
  function close(){
    toggle(false)
    search('')
    trigger.current.focus({preventScroll:true})
  }
  function key(e){
    if(!open||e.nativeEvent.isComposing||e.keyCode===229)return
    if(e.key==='Escape'){
      e.preventDefault()
      close()
    }else if(e.target.type==='search'&&visible.length){
      if(e.key==='Enter'){
        e.preventDefault()
        change(visible[0].id)
        close()
      }else if(e.key==='ArrowDown'){
        e.preventDefault()
        list.current.querySelector('input')?.focus()
      }
    }
  }
  return <div className="note-font" onKeyDown={key}>
    <button type="button" className="note-font-toggle" ref={trigger} aria-expanded={open}
      onClick={()=>open?close():toggle(true)}>
      {title}
      <span><b>{current?.name||family||choices[0].name}</b><Icon name="chevronDown" size={14}/></span>
    </button>
    {open&&<div className="note-font-panel">
      <label className="note-font-search">
        <Icon name="search" size={15}/>
        <input type="search" autoFocus aria-label={t('搜索字体','Search fonts')}
          placeholder={t('搜索中文或英文字体名称','Search by font name')} value={query}
          onChange={e=>search(e.target.value)} spellCheck={false}/>
        <span>{visible.length}</span>
      </label>
      {missing&&<small role="status">{t('本机找不到所选字体，已使用系统字体。','This font is unavailable. Using the system font.')}</small>}
      <div className="note-font-options" role="radiogroup" aria-label={title} ref={list}>
        {!visible.length&&<p>{t('没有匹配的字体，请换个名称试试。','No matching fonts. Try another name.')}</p>}
        {visible.map(({id,name,group,family},i)=><div key={id}>
          {group!==visible[i-1]?.group&&<strong>{groups[group]}</strong>}
          <label title={family}>
            <input type="radio" name="note-font" value={id} checked={value===id} onChange={()=>change(id)}/>
            <Icon name="check" size={15}/>
            <span>{name}{group!==0&&name!==family&&<small>{family}</small>}</span>
            <b aria-hidden="true" style={{fontFamily:noteFontStack(id)}}>{t('笔记 Aa 12','Notes Aa 12')}</b>
          </label>
        </div>)}
      </div>
    </div>}
  </div>
}
