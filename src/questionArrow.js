const normals={
  left:{x:-1,y:0},right:{x:1,y:0},top:{x:0,y:-1},bottom:{x:0,y:1},
}
const shift=(a,v,k)=>({x:a.x+v.x*k,y:a.y+v.y*k})
const mix=(a,b,t=.5)=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t})
const dot=(a,b)=>a.x*b.x+a.y*b.y
const xy=p=>p.x+' '+p.y

// The adjacent control point defines the tangent at either end. Inset the
// shaft under the dart, leaving enough tangent even on a tight, short turn.
function endpoint(tip,control,shown,size,pixel){
  if(!shown)return {shaft:tip,dart:''}
  const dx=tip.x-control.x,dy=tip.y-control.y
  const distance=Math.hypot(dx,dy)
  if(!distance)return {shaft:tip,dart:''}
  const axis={x:dx/distance,y:dy/distance}
  const wing={x:-axis.y,y:axis.x}
  const inset=Math.min(distance*.75,size*.7,Math.max(pixel,size*.48))
  const base=shift(tip,axis,-size)
  const dart='M'+xy(tip)+'L'+xy(shift(base,wing,size*.42))+'L'+xy(shift(tip,axis,-size*.75))+
    'L'+xy(shift(base,wing,-size*.42))+'Z'
  return {shaft:shift(tip,axis,-inset),dart}
}

// Endpoints and paths use the SVG's own coordinate system. scale is the
// number of CSS pixels per SVG unit, independent of the board's world zoom.
export function questionArrow(start,end,{startEdge,endEdge,scale=1,direction='forward'}={}){
  const dx=end.x-start.x,dy=end.y-start.y
  const length=Math.hypot(dx,dy)
  if(!length||!Number.isFinite(length))return {path:'',head:'',tailHead:''}
  const pixel=Number.isFinite(scale)&&scale>0?1/scale:1
  const from=Object.hasOwn(normals,startEdge)?normals[startEdge]:null
  const to=Object.hasOwn(normals,endEdge)?normals[endEdge]:null
  const axis={x:dx/length,y:dy/length}
  // A free connector eases in and out along the writing direction. Fade the
  // bend for short and near-vertical spans instead of flipping axes mid-drag.
  const vertical=(from||to)?.y
  const bend=Math.min(1,length/(50*pixel),1.85*Math.abs(vertical?dy:dx)/length)
  const along=1/3+.13*bend,across=1/3-.30*bend
  const free={x:dx*(vertical?across:along),y:dy*(vertical?along:across)}
  const arm=Math.min(length*.44,145*pixel)
  // Route once in anchor order, so changing arrow direction leaves the
  // control points and the inside of the turn in place.
  let first=from?shift(start,from,arm):shift(start,free,1)
  let last=to?shift(end,to,arm):shift(end,free,-1)
  let middle=''
  const backA=from?-dot(from,axis):0,backB=to?dot(to,axis):0
  const reverse=Math.max(backA,backB)
  const span=vertical?dx:dy
  if(from&&from===to&&Math.abs(span)>10*pixel){
    // Two ports on the same side need room beyond the wider frame. Join
    // the two quarter turns at a common tangent outside both borders.
    const reach=Math.min(96*pixel,Math.abs(span)*.47+6*pixel)
    const center=mix(start,end)
    const turn=shift(center,from,Math.abs(dot(axis,from))*length/2+reach)
    first=shift(start,from,dot({x:turn.x-start.x,y:turn.y-start.y},from)*.62)
    const b=shift(turn,vertical?{x:1,y:0}:{x:0,y:1},-span*.28)
    last=shift(end,to,dot({x:turn.x-end.x,y:turn.y-end.y},to)*.62)
    middle=xy(b)+' '+xy(turn)+'S'
  }else if(reverse>.71){
    // Split the cubic at its midpoint if a port faces away. Ease the turn
    // outward on that side. Opposite ports need opposing turns to avoid a loop.
    const t=Math.min(1,(reverse-.71)/.26)
    const lift=Math.min(length*.30,70*pixel)*t*t*(3-2*t)
    const n={x:axis.y,y:-axis.x}
    const offset=dot(n,backA>=backB?from:to)<0?-lift:lift
    const b=mix(first,last)
    first=mix(start,first,.5+.3*t)
    last=mix(end,last,.5+.3*t)
    const p=shift(mix(first,b),n,offset)
    const q=shift(mix(b,last),n,from&&to&&dot(from,to)<0?-offset:offset)
    middle=xy(p)+' '+xy(mix(p,q))+'S'
  }
  const size=Math.min(9.5*pixel,length*.37)
  const a=endpoint(start,first,direction==='reverse'||direction==='both',size,pixel)
  const b=endpoint(end,last,direction!=='reverse'&&direction!=='none',size,pixel)
  const path='M'+xy(a.shaft)+'C'+xy(first)+' '+middle+xy(last)+' '+xy(b.shaft)
  return {path,head:b.dart,tailHead:a.dart}
}
