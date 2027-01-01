import {useLayoutEffect,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import Icon from './Icons'
import './ActionMenu.css'

// Keep the real focus and text selection in the editor, including during keyboard navigation.
export default function ActionMenu({point,label,items,close}){
  const root=useRef(null)
  const [active,highlight]=useState(-1)
  const host=point.host||document.body
  useLayoutEffect(()=>{
    const box=root.current
    const {width,height}=box.getBoundingClientRect()
    const at=(p,size,limit)=>Math.max(6,Math.min(p,limit-size-6))
    box.style.left=at(point.x,width,innerWidth)+'px'
    box.style.top=at(point.y,height,innerHeight)+'px'
    function outside(e){if(!box.contains(e.target)&&!point.anchor?.contains(e.target))close()}
    function scroll(e){if(e.target!==box&&!box.contains(e.target))close()}
    function keys(e){
      if(e.isComposing)return
      const enabled=items.map((item,i)=>item&&!item.disabled?i:-1).filter(i=>i>=0)
      if(!enabled.length)return
      const index=enabled.indexOf(active)
      let cursor
      switch(e.key){
        case 'Escape':case 'Tab':close();break
        case 'ArrowDown':cursor=enabled[(index+1)%enabled.length];break
        case 'ArrowUp':cursor=enabled[index<=0?enabled.length-1:index-1];break
        case 'Home':cursor=enabled[0];break
        case 'End':cursor=enabled.at(-1);break
        case 'Enter':case ' ':
          if(!e.repeat)box.querySelector('[data-row="'+(index<0?enabled[0]:active)+'"]')?.click()
          break
        default:
          if(['Meta','Control','Shift','Alt'].includes(e.key))return
          close();return
      }
      e.preventDefault()
      e.stopPropagation()
      if(cursor!=null){
        highlight(cursor)
        box.querySelector('[data-row="'+cursor+'"]')?.scrollIntoView({block:'nearest'})
      }
    }
    document.addEventListener('pointerdown',outside,true)
    document.addEventListener('keydown',keys,true)
    document.addEventListener('scroll',scroll,true)
    window.addEventListener('blur',close)
    window.addEventListener('resize',close)
    return ()=>{
      document.removeEventListener('pointerdown',outside,true)
      document.removeEventListener('keydown',keys,true)
      document.removeEventListener('scroll',scroll,true)
      window.removeEventListener('blur',close)
      window.removeEventListener('resize',close)
    }
  },[point,active,items,close])
  return createPortal(<div ref={root} className="frock-actions" role="menu" aria-label={label}
    onMouseDown={e=>{e.preventDefault();e.stopPropagation()}}
    onPointerDown={e=>e.stopPropagation()} onDoubleClick={e=>e.stopPropagation()}
    onContextMenu={e=>{e.preventDefault();e.stopPropagation()}}>
    {items.map((entry,i)=>entry?<button key={entry.label} role="menuitem" type="button" tabIndex={-1}
      data-row={i} data-current={active===i} disabled={!!entry.disabled} data-danger={entry.danger||undefined}
      onMouseMove={()=>highlight(i)} onClick={e=>{e.stopPropagation();close();entry.run()}}>
      <Icon name={entry.icon||'more'} size={16}/><span>{entry.label}</span>{entry.hint&&<kbd>{entry.hint}</kbd>}
    </button>:<hr key={i}/>)}
  </div>,host)
}
