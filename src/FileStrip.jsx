import {t as loc,useLanguage} from './i18n.js'
import {useLayoutEffect,useRef} from 'react'
import Icon from './Icons'
import FileIcon from './FileIcon'

export default function FileStrip({tabs,active,blocked,open,close,beside,right,children,back}) {
  useLanguage()
  const current=useRef(null)
  useLayoutEffect(()=>{
    const t=current.current
    if (!t) return
    const bar=t.parentElement
    if(t.offsetLeft<bar.scrollLeft || t.offsetLeft+t.offsetWidth>bar.scrollLeft+bar.clientWidth)
      bar.scrollLeft=t.offsetLeft-(bar.clientWidth-t.offsetWidth)/2
  },[active])
  return <nav className="file-strip" aria-label={right?loc('右栏文件','Files on the right'):loc('左栏文件','Files on the left')}>
    {back?<button className="back-board" disabled={blocked} title={right?loc('关闭右侧','Close right pane'):loc('返回画布','Back to canvas')} aria-label={right?loc('关闭右侧','Close right pane'):loc('返回画布','Back to canvas')} onClick={back}>
      <Icon name={right?'close':'board'} size={16}/>{!right&&<span>{loc('画布','Canvas')}</span>}
    </button>:<span>{right?loc('右','Right'):loc('左','Left')}</span>}
    <div className="file-scroll" onWheel={e=>{if(Math.abs(e.deltaY)>Math.abs(e.deltaX)) e.currentTarget.scrollLeft+=e.deltaY}}>
      {tabs.map(t=><div key={t.path} className="file-chip" ref={active===t.path?current:null} data-current={active===t.path}>
        <button disabled={blocked} title={t.path} aria-current={active===t.path?'page':undefined}
          onClick={e=>{if(e.shiftKey) beside(t);else if(active!==t.path) open(t)}}>
          <FileIcon name={t.name} kind={t.kind} size={16}/><span>{t.name}</span>
        </button>
        <button disabled={blocked} aria-label={loc('关闭标签 ','Close tab ')+t.name} onClick={()=>close(t)}><Icon name="close" size={13}/></button>
      </div>)}
    </div>
    {children}
    {active && !children && <button title={right?loc('移到左栏','Move to left pane'):loc('移到右栏','Move to right pane')} disabled={blocked} onClick={()=>beside(tabs.find(t=>t.path===active))}><Icon name={right?'chevronLeft':'arrowRight'} size={16}/></button>}
  </nav>
}
