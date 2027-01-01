import {t} from './i18n.js'
import {titleWithKey} from './shortcuts'
import {useEffect,useMemo,useRef,useState} from 'react'
import Icon from './Icons'
import {mapCenter,mapProjection} from './boardGeometry'
import './BoardMinimap.css'

const W=192,H=108
const arrows={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}

function local(event){
  const box=event.currentTarget.getBoundingClientRect()
  return {x:(event.clientX-box.left)*W/box.width,y:(event.clientY-box.top)*H/box.height}
}

export default function BoardMinimap({nodes,edges,edgePaths,stage,view,setView,ids,close}){
  const [size,resize]=useState(null)
  const [frozen,freeze]=useState(null)
  const drag=useRef(null)
  // The stage ref is attached after its children's layout effects on launch.
  useEffect(()=>{
    const el=stage.current
    if(!el)return
    const observer=new ResizeObserver(()=>resize({w:el.clientWidth,h:el.clientHeight}))
    observer.observe(el)
    return ()=>observer.disconnect()
  },[stage])

  const {groups,cards,links}=useMemo(()=>{
    const groups=[],cards=[],links=[]
    const byId=new Map()
    for(const node of nodes){
      if(node.type==='group')groups.push(node)
      else cards.push(node)
      byId.set(node.id,node)
    }
    for(const edge of edges){
      const a=byId.get(edge.fromNode),b=byId.get(edge.toNode)
      if(!a||!b)continue
      const d=edgePaths?.get(edge.id)?.d ??
        ('M'+(a.x+a.width/2)+' '+(a.y+a.height/2)+'L'+(b.x+b.width/2)+' '+(b.y+b.height/2))
      links.push(<path key={edge.id} d={d}/>)
    }
    return {groups,cards,links}
  },[nodes,edges,edgePaths])

  if(!size?.w||!size.h||!nodes.length)return null
  const {w,h}=size
  const projection=frozen||mapProjection(nodes,view,w,h,W,H)
  const {scale,left,top}=projection
  const centerX=left+(w/2-view.x)/view.k*scale
  const centerY=top+(h/2-view.y)/view.k*scale
  // Keep a visible grab target when distant cards make the viewport very small.
  const width=Math.max(3,w/view.k*scale),height=Math.max(3,h/view.k*scale)
  const frame={x:centerX-width/2,y:centerY-height/2,width,height}

  function thumbnail(node){
    const group=node.type==='group'
    return <rect key={node.id} className={group?'map-group':'map-card'} data-selected={ids.has(node.id)}
      x={node.x} y={node.y} rx={(group?3:1.6)/scale}
      width={Math.max(node.width,2/scale)} height={Math.max(node.height,2/scale)}/>
  }

  function seek(event){
    const hold=drag.current
    if(!hold||hold.id!==event.pointerId)return
    event.stopPropagation()
    const {x,y}=local(event)
    // Clicking anywhere recentres. Grabbing the viewport preserves the grab offset.
    if(!hold.moved&&Math.hypot(x-hold.x,y-hold.y)>2)hold.moved=true
    if(hold.inside&&!hold.moved&&event.type!=='pointerup')return
    const cx=Math.max(0,Math.min(W,x-(hold.moved?hold.dx:0)))
    const cy=Math.max(0,Math.min(H,y-(hold.moved?hold.dy:0)))
    setView(mapCenter(hold.projection,cx,cy,view.k,w,h))
  }
  function begin(event){
    if(event.button!==0||drag.current)return
    event.preventDefault()
    event.stopPropagation()
    const {x,y}=local(event)
    const dx=x-centerX,dy=y-centerY
    const inside=Math.abs(dx)<=Math.max(width/2,5)&&Math.abs(dy)<=Math.max(height/2,5)
    drag.current={id:event.pointerId,x,y,inside,projection,dx:inside?dx:0,dy:inside?dy:0}
    // The projection includes the viewport. Keep it fixed while panning across the map.
    freeze(projection)
    event.currentTarget.setPointerCapture(event.pointerId)
    if(!inside)seek(event)
  }
  function end(event){
    if(drag.current?.id!==event.pointerId)return
    event.stopPropagation()
    if(event.type==='pointerup')seek(event)
    drag.current=null
    freeze(null)
  }
  function navigate(event){
    if(event.altKey||event.metaKey||event.ctrlKey)return
    const direction=arrows[event.key]
    if(!direction&&event.key!=='Escape')return
    event.preventDefault()
    event.stopPropagation()
    if(!direction){close();return}
    const step=event.shiftKey ? .35 : .12
    setView({...view,x:view.x-direction[0]*step*w,y:view.y-direction[1]*step*h})
  }

  return <section className="board-map board-float" aria-label={t("画布导航图", "Canvas minimap")} data-compact={cards.length<3}
    onDoubleClick={event=>event.stopPropagation()} onKeyDown={navigate}>
    <div className="board-map-bar">
      <span>{t("导航图", "Minimap")}</span>
      <small>{cards.length?cards.length+t(" 张卡片", cards.length===1?" card":" cards"):groups.length+t(" 个分组", groups.length===1?" group":" groups")}</small>
      <button type="button" aria-label={t("关闭导航图", "Close minimap")} title={titleWithKey(t("收起导航图", "Collapse minimap"),'minimap')} onClick={close}>
        <Icon name="close" size={13}/>
      </button>
    </div>
    <svg viewBox={'0 0 '+W+' '+H} tabIndex={0} aria-label={t("画布缩略图", "Canvas minimap")}
      aria-description={t("单击定位，拖动视口或使用方向键平移", "Click to jump, drag the viewport or pan with arrow keys")} data-dragging={!!frozen}
      onPointerDown={begin} onPointerMove={seek} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}>
      <title>{t("单击定位 · 拖动视口平移", "Click to jump · Drag the viewport to pan")}</title>
      <rect {...frame} rx="3" className="map-paper"/>
      <g transform={'translate('+left+' '+top+') scale('+scale+')'}>
        {groups.map(thumbnail)}
        <g className="map-links">{links}</g>
        {cards.map(thumbnail)}
      </g>
      <rect {...frame} rx="3" className="board-map-window"/>
    </svg>
  </section>
}
