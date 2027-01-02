import {useLayoutEffect,useRef,useState} from 'react'
import {t,useLanguage} from './i18n.js'
import Icon from './Icons'
import {markStyle,isMarkColor} from './markStyle.js'
import {placeMarkToolbar} from './markToolbarPosition.js'
import './MarkToolbar.css'

const palette=[
  ['#3574c5','蓝色','Blue'],['#7957c9','紫色','Violet'],['#cb5185','玫红','Rose'],
  ['#d74442','红色','Red'],['#d87b12','橙色','Orange'],['#22885d','绿色','Green'],
  ['#128e9b','青色','Teal'],['#606775','石墨灰','Graphite']
]
const directions=[
  ['forward','正向','Forward'],['reverse','反向','Reverse'],
  ['both','双向','Both ends'],['none','无箭头','No arrows']
]
const stop=e=>e.stopPropagation()

function Direction({value}){
  return <svg width="27" height="14" viewBox="0 0 28 14" fill="none" stroke="currentColor"
    strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M3 7h22"/>
    {(value==='both'||value==='forward')&&<path d="m20 2 5 5-5 5"/>}
    {(value==='both'||value==='reverse')&&<path d="M8 2 3 7l5 5"/>}
  </svg>
}

function CustomColor({color,apply,cancel}){
  const [value,set]=useState(color)
  const input=useRef(null)
  useLayoutEffect(()=>{input.current.focus({preventScroll:true});input.current.select()},[])
  let hex=value.trim().replace(/^#/,'')
  if(hex.length===3)hex=Array.from(hex,x=>x+x).join('')
  const next='#'+hex.toLowerCase(),valid=isMarkColor(next)
  const commit=()=>{if(valid)apply(next)}
  return <div className="mark-custom">
    <i style={{backgroundColor:valid?next:color}}/>
    <input ref={input} value={value} placeholder="#3574C5" aria-label={t('自定义颜色 HEX','Custom color HEX')}
      aria-invalid={!valid} autoComplete="off" spellCheck={false} maxLength={7}
      onChange={e=>set(e.target.value)} onKeyDown={e=>{
        if(e.nativeEvent.isComposing)return
        if(e.key==='Enter'||e.key==='Escape'){
          e.preventDefault();stop(e)
          if(e.key==='Enter')commit()
          else cancel()
        }
      }}/>
    <button type="button" disabled={!valid} onClick={commit}>{t('应用','Apply')}</button>
  </div>
}

// Render in the owning pane, outside CodeMirror's scaled content. The selected
// SVG node can be replaced on any measured update, including a history change.
export default function MarkToolbar({item,onChange,onRemove,onClose}){
  useLanguage()
  const ref=useRef(null)
  const [custom,setCustom]=useState(false)
  const {stroke,dashed,direction}=markStyle(item)
  const arrow=item.kind==='question'
  const title=arrow?t('箭头样式','Arrow style'):item.kind==='textFrame'?t('文字框样式','Frame style'):t('下划线样式','Underline style')
  useLayoutEffect(()=>{
    const el=ref.current,host=el.parentElement
    const editor=host.matches('.folder-document')
    const surface=editor?host.querySelector('.markdown-workspace'):host
    const layer=host.querySelector(editor?'.frock-quick-lines':':scope > .canvas-quick-marks')
    if(!surface||!layer)return
    const scroller=host.closest('.ic-board.is-expanded')?null:host.closest('.markdown-workspace')
    let frame
    function place(){
      const target=layer.querySelector('.is-selected')
      const a=target?.getBoundingClientRect(),outer=host.getBoundingClientRect()
      const pane=surface.getBoundingClientRect(),r=el.getBoundingClientRect()
      const clip=scroller?.getBoundingClientRect()||pane
      const visible={
        left:Math.max(pane.left,clip.left,0),right:Math.min(pane.right,clip.right,window.innerWidth),
        top:Math.max(pane.top,clip.top,0),bottom:Math.min(pane.bottom,clip.bottom,window.innerHeight)
      }
      const neighbors=Array.from(layer.children)
        .filter(n=>n!==target&&n.matches('g'))
        .map(n=>n.getBoundingClientRect())
      const pos=a&&placeMarkToolbar(visible,a,r.width,r.height,neighbors)
      el.style.visibility=pos?'visible':'hidden'
      if(!pos)return
      const scale=outer.width/host.offsetWidth||1
      el.style.left=(pos.x-outer.left)/scale-host.clientLeft+'px'
      el.style.top=(pos.y-outer.top)/scale-host.clientTop+'px'
    }
    const queue=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(place)}
    const size=new ResizeObserver(queue)
    size.observe(el);size.observe(surface)
    const changes=new MutationObserver(queue)
    changes.observe(layer,{childList:true,subtree:true,attributes:true})
    window.addEventListener('scroll',queue,true)
    window.addEventListener('resize',queue)
    place()
    return ()=>{
      changes.disconnect();size.disconnect();cancelAnimationFrame(frame)
      window.removeEventListener('scroll',queue,true)
      window.removeEventListener('resize',queue)
    }
  },[item.id])

  function hideCustom(){
    setCustom(false)
    const host=ref.current?.parentElement
    const owner=host?.matches('.folder-document')?host.querySelector('.studio-live .cm-content'):host
    owner?.focus({preventScroll:true})
  }
  function choose(color){
    if(custom)hideCustom()
    onChange({stroke:color})
  }
  const colorLabel=t('自定义颜色','Custom color')
  const removeLabel=arrow?t('删除箭头','Delete arrow'):item.kind==='textFrame'?t('删除文字框','Delete frame'):t('删除下划线','Delete underline')
  return <div className="mark-toolbar controls" role="group" ref={ref} data-kind={item.kind}
    aria-label={title} onPointerDown={stop} onMouseDown={e=>{stop(e);if(e.target.closest('button'))e.preventDefault()}}
    onClick={stop} onDoubleClick={stop} onContextMenu={stop} onKeyDown={e=>{
      if(e.key==='Escape'&&!e.nativeEvent.isComposing){e.preventDefault();onClose()}
      stop(e)
    }}>
    <div className="mark-toolbar-title">
      <strong>{title}</strong>
      <button type="button" className="mark-remove" aria-label={removeLabel} title={removeLabel} onClick={onRemove}><Icon name="trash" size={15}/></button>
      <button type="button" aria-label={t('关闭样式栏','Close style panel')} title={t('关闭 · Esc','Close · Esc')} onClick={onClose}><Icon name="close" size={16}/></button>
    </div>
    <div className="mark-palette" role="group" aria-label={t('颜色','Color')}>
      {palette.map(([value,zh,en])=><button key={value} type="button" data-color={value} title={t(zh,en)}
        aria-label={t(zh,en)} aria-pressed={stroke===value} style={{'--swatch':value}}
        onClick={()=>choose(value)}>{stroke===value&&<Icon name="check" size={14}/>}</button>)}
      <button className="mark-custom-toggle" type="button" aria-label={colorLabel}
        title={colorLabel+' · HEX'} aria-expanded={custom} onClick={()=>custom?hideCustom():setCustom(true)}>
        {palette.some(([value])=>value===stroke)?<span>+</span>:<i style={{backgroundColor:stroke}}/>}
      </button>
    </div>
    {custom&&<CustomColor color={stroke} cancel={hideCustom} apply={choose}/>}
    <div className="mark-options">
      <div className="mark-segment" role="group" aria-label={t('线型','Line style')}>
        {[false,true].map(dash=>{
          const label=dash?t('虚线','Dashed'):t('实线','Solid')
          return <button type="button" data-dashed={dash} key={String(dash)} aria-label={label} title={label}
            aria-pressed={dashed===dash} onClick={()=>onChange({dashed:dash})}>
            <svg width="25" height="12" viewBox="0 0 25 12" aria-hidden="true">
              <path d="M2 6H23" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeDasharray={dash?'4 4':undefined}/>
            </svg>
            {!arrow&&label}
          </button>
        })}
      </div>
      {arrow&&<div className="mark-segment mark-directions" role="group" aria-label={t('箭头方向','Arrow direction')}>
        {directions.map(([value,zh,en])=><button type="button" key={value} data-direction={value} title={t(zh,en)}
          aria-label={t(zh,en)} aria-pressed={direction===value} onClick={()=>onChange({direction:value})}>
          <Direction value={value}/>
        </button>)}
      </div>}
    </div>
  </div>
}
