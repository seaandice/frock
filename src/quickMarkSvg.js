import {questionArrow} from './questionArrow.js'
import {frameRadius,corner,opposite} from './textFrames.js'
import {markStyle} from './markStyle.js'

export const blue='#3574c5'
export function svgElement(tag,attrs){
  const node=document.createElementNS('http://www.w3.org/2000/svg',tag)
  for(const [key,value] of Object.entries(attrs))node.setAttribute(key,value)
  return node
}

function outline(b){
  return {x:b.left,y:b.top,width:b.right-b.left,height:b.bottom-b.top,rx:frameRadius(b)}
}

function textFrame({item,box,draft},selected,highlight,unit){
  const {stroke,dashed}=markStyle(item)
  const group=svgElement('g',{stroke,color:stroke,class:[
    selected?'is-selected':'',highlight?'is-docked':'',draft?'is-preview':''
  ].join(' ')})
  const attrs=outline(box)
  if(draft)group.dataset.frameDraft='true'
  else{
    group.dataset.textFrame=item.id
    group.appendChild(svgElement('rect',{...attrs,class:'quick-frame-hit','stroke-width':9*unit}))
  }
  group.appendChild(svgElement('rect',{...attrs,class:'quick-frame-edge','stroke-width':(highlight?2.2:1.6)*unit,
    'stroke-dasharray':dashed?6*unit+' '+5*unit:'none'}))
  if(selected&&!draft){
    for(const key of Object.keys(opposite)){
      const {x,y}=corner(box,key)
      group.appendChild(svgElement('rect',{x:x-4*unit,y:y-4*unit,width:8*unit,height:8*unit,rx:2*unit,
        'data-grip':key,'stroke-width':1.6*unit,fill:'var(--surface)'}))
    }
  }
  return group
}

function snapDot(p,color,unit){
  return svgElement('circle',{cx:p.x,cy:p.y,r:7*unit,fill:color,stroke:color,'fill-opacity':.16,
    'data-snap-edge':p.dock.edge,'stroke-width':unit})
}
function arrow({item,start,end,draft},selected,scale){
  const {stroke:color,dashed,direction}=markStyle(item),unit=1/scale
  const {path,head,tailHead}=questionArrow(start,end,{startEdge:start.dock?.edge,endEdge:end.dock?.edge,scale,direction})
  const group=svgElement('g',{stroke:color,color,class:selected?'is-selected':'','stroke-width':1.9*unit})
  if(draft){
    group.dataset.arrowDraft='true'
    if(!path){
      group.appendChild(start.dock?snapDot(start,color,unit):
        svgElement('circle',{cx:start.x,cy:start.y,r:3*unit,fill:'var(--surface)'}))
      return group
    }
  }
  else{
    group.dataset.question=item.id
    group.appendChild(svgElement('path',{d:path,class:'quick-line-hit','stroke-width':10*unit}))
  }
  group.appendChild(svgElement('path',{d:path,class:'quick-line-curve','stroke-dasharray':dashed?6*unit+' '+5*unit:'none'}))
  for(const [name,p,tip,oppositeTip] of [['start',start,tailHead,head],['end',end,head,tailHead]]){
    if(tip)group.appendChild(svgElement('path',{d:tip,'data-tip':name,class:'quick-line-head',fill:color,stroke:'none'}))
    if(draft&&p.dock)group.appendChild(snapDot(p,color,unit))
    if(selected||(!tip&&oppositeTip)){
      group.appendChild(svgElement('circle',{cx:p.x,cy:p.y,r:(selected?4.8:2.9)*unit,
        fill:tip||!oppositeTip?'transparent':'var(--surface)','data-endpoint':name,
        'stroke-width':(selected?1.3:1.9)*unit}))
    }
  }
  return group
}

export function paintMarks(svg,scene,selected){
  if(!scene){
    if(svg.childElementCount)svg.replaceChildren()
    return
  }
  const {frames,arrows,guides,preview,scale}=scene,unit=1/scale
  const nodes=[]
  const hot=new Set()
  if(scene.hoverDock)hot.add(scene.hoverDock.dock.id)
  for(const a of arrows)if(a.draft){
    for(const p of [a.start,a.end])if(p.dock)hot.add(p.dock.id)
  }
  for(const f of frames)nodes.push(textFrame(f,!!selected&&selected===f.item?.id,hot.has(f.item?.id),unit))
  for(const a of arrows)nodes.push(arrow(a,!a.draft&&!!selected&&selected===a.item?.id,scale))
  if(scene.hoverDock)nodes.push(snapDot(scene.hoverDock,blue,unit))
  for(const {axis,at,from,to} of guides){
    nodes.push(svgElement('path',{'data-align-axis':axis,d:axis==='x'?'M'+at+' '+from+'V'+to:'M'+from+' '+at+'H'+to,
      stroke:'#9571e1','stroke-width':unit,'stroke-dasharray':3*unit+' '+3*unit}))
  }
  if(preview)nodes.push(svgElement('path',{d:preview,stroke:blue}))
  svg.replaceChildren(...nodes)
}
