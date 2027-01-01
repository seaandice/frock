import {t,useLanguage} from './i18n.js'
import {memo} from 'react'
import {boundsOf} from './boardGeometry'
import {arrowHead,colorOf} from './canvas'
import {summaryLines} from './cardTitles'
import {layoutEdges} from './edgeLayout'
import {nodeName,roleOf} from './logicEdits'
import {logicMode} from './logicModel'
import {circuitCaption} from './logicLabels'
import {logicRoutes} from './logicRoutes'
import './DiagramPreview.css'

function units(text){
  return Array.from(text).reduce((sum,c)=>sum+(c===' '?.32:c.codePointAt(0)>255?1:.68),0)
}

function caption(text,width,size){
  const chars=Array.from(text)
  if(units(text)*size<=width)return text
  let value='',room=width/size-1
  for(const c of chars){
    room-=units(c)
    if(room<0)break
    value+=c
  }
  return value.trimEnd()+'…'
}

function PreviewNode({node,logic,existing,scale}){
  const {x,y,width:w,height:h}=node
  const kind=logic?roleOf(node):'card'
  const diamond=kind==='decision'
  const round=kind==='input'||kind==='topic'
  const lines=!logic&&node.type==='text'?summaryLines(node.text.slice(0,512)):[]
  const name=String(logic?nodeName(node):node.moyuTitle||node.label||lines[0]||t('卡片','Card')).replace(/\s+/g,' ').trim()
  const detail=lines.find(line=>line!==name)
  const preferred=Math.min(h*.4,w*.38,Math.max(14,11.5/scale))
  const room=w*(diamond?.60:round?.80:.88)
  const symbol=logic&&circuitCaption(name,kind)?.symbol
  const label=symbol&&(scale<.62||/[=＝⊕∧∨]/u.test(name)||units(name)*preferred>room)?symbol:name
  const size=Math.max(preferred*.72,Math.min(preferred,room/(units(label)||1)))
  const showDetail=detail&&scale*h>=52&&size*2.7<h
  return <g transform={'translate('+x+' '+y+')'} className="dp-node" data-existing={existing}
    style={{'--dp-color':existing?'var(--muted)':colorOf(node.color)||'#5084ce'}}>
    <title>{(existing?t('已有 · ','Existing · '):'')+name}</title>
    {diamond?<polygon points={[0,h/2,w/2,0,w,h/2,w/2,h].join(' ')}/>:
      <rect width={w} height={h} rx={round?h/2:logic?13:17}/>}
    <text x={w/2} y={h/2-(showDetail?size*.62:0)} fontSize={size}>{caption(label,room,size)}</text>
    {showDetail&&<text className="dp-detail" x={w/2} y={h/2+size*.69} fontSize={size*.8}>
      {caption(detail,room,size*.8)}
    </text>}
  </g>
}

// Keep the coordinates of the actual proposal. Unrelated content on a large
// canvas must not shrink the new drawing into a single pixel.
function DiagramPreview({doc,added,large=false}){
  useLanguage()
  const fresh=new Set(added.nodes.map(n=>n.id))
  const linked=new Set(added.edges.flatMap(e=>[e.fromNode,e.toNode]))
  const previous=doc.nodes.filter(n=>linked.has(n.id)&&!fresh.has(n.id))
  const nodes=previous.concat(added.nodes)
  if(!nodes.length)return null
  const logic=doc.moyuDiagram==='logic'
  const circuit=logic&&logicMode(doc)==='circuit'
  const routes=logic?logicRoutes(nodes,added.edges,logicMode(doc)):layoutEdges(nodes,added.edges)
  const wires=added.edges.map(edge=>({edge,path:routes.get(edge.id)})).filter(w=>w.path)
  // Include long detours before fitting, e.g. a return path below both ends.
  const bends=wires.flatMap(({path})=>path.segments?.map(([, [x,y]])=>({x,y,width:0,height:0}))||[])
  const bounds=boundsOf(nodes.concat(bends))
  const zoom=large?1.85:1
  const scale=Math.min(1,340*zoom/bounds.width,155*zoom/bounds.height)
  const arrow=Math.min(26,6/scale)
  const labelSize=Math.min(30,9/scale)
  const w=370*zoom/scale,h=177*zoom/scale
  const view=[bounds.x+(bounds.width-w)/2,bounds.y+(bounds.height-h)/2,w,h]
  return <svg className="diagram-preview" viewBox={view.join(' ')} role="img"
    aria-label={t('绘图预览，新增 ','Preview, adding ')+fresh.size+t(' 个节点、',' nodes, ')+wires.length+t(' 条连线',' connections')}>
    {wires.map(({edge,path})=><g key={edge.id} className="dp-wire"
      strokeLinecap={circuit?'butt':undefined} strokeLinejoin={circuit?'miter':undefined}>
      {edge.label&&<title>{edge.label}</title>}
      <path d={path.d} fill="none" stroke="currentColor" strokeWidth="1.2" vectorEffect="non-scaling-stroke"/>
      {edge.toEnd!=='none'&&<path d={arrowHead(path.end,Math.min(arrow,path.arrowLimit??arrow))}/>}
      {edge.fromEnd==='arrow'&&<path d={arrowHead(path.start,arrow)}/>}
    </g>)}
    {wires.map(({edge,path})=>{
      const label=path.label
      if(!label||!edge.label||scale*labelSize<6)return null
      const {x,y}=label
      const text=scale<.6?label.text.replace(/\s*([=⊕∧∨])\s*/g,'$1'):label.text
      const size=Math.min(labelSize,(label.width||Infinity)/units(text))
      if(size*scale<6)return null
      const width=units(text)*size+6/scale
      if(nodes.some(n=>x+width/2>n.x&&x-width/2<n.x+n.width&&y+size*.6>n.y&&y-size*.6<n.y+n.height))return null
      return <text className="dp-label" key={edge.id} x={x} y={y} fontSize={size}>
        <title>{edge.label}</title>{text}
      </text>
    })}
    {nodes.map(node=><PreviewNode key={node.id} node={node} existing={!fresh.has(node.id)} logic={logic} scale={scale}/>)}
  </svg>
}

export default memo(DiagramPreview)
