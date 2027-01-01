import {groupInputs} from './circuitPorts.js'
import {layoutEdges} from './edgeLayout.js'
import {anchor,sides} from './canvas.js'

const cx=n=>n.x+n.width/2, cy=n=>n.y+n.height/2
const isHorizontal=side=>side==='left'||side==='right'
const opposite={left:'right',right:'left',top:'bottom',bottom:'top'}
const rect=(n,gap)=>({left:n.x-gap,top:n.y-gap,right:n.x+n.width+gap,bottom:n.y+n.height+gap})
const crosses=({left,top,right,bottom},[[x,y],[u,v]])=>
  Math.min(x,u)<right && Math.max(x,u)>left && Math.min(y,v)<bottom && Math.max(y,v)>top

// Choose ports from geometry, not rank. With space in both dimensions, a
// horizontal output and vertical input form a single elbow (or vice versa).
function orient(edge,a,b,free){
  const dx=cx(b)-cx(a),dy=cy(b)-cy(a)
  const h=dx<0?'left':'right',v=dy<0?'top':'bottom'
  const gapX=Math.abs(dx)-(a.width+b.width)/2
  const gapY=Math.abs(dy)-(a.height+b.height)/2
  let fromSide=gapX>=gapY?h:v,toSide=opposite[fromSide]
  if(!dx&&!dy){
    fromSide='right'
    toSide='top'
  }else if(!free && Math.abs(dx)>a.width/2+24 && Math.abs(dy)>b.height/2+24){
    fromSide=h
    toSide=opposite[v]
  }else if(!free && Math.abs(dx)>b.width/2+24 && Math.abs(dy)>a.height/2+24){
    fromSide=v
    toSide=opposite[h]
  }else if(Math.max(gapX,gapY)<16){
    // A direct connector would disappear between touching modules. Route out
    // and back on the same side, leaving enough clearance for an arrow.
    fromSide=toSide=gapX>=gapY?'top':'left'
  }
  // An old pinned port may be hidden by the opposite module after a drag.
  // Reattach just for display instead of folding the wire through the bodies.
  let pinFrom=sides.includes(edge.fromSide),pinTo=sides.includes(edge.toSide)
  let {moyuFromOffset,moyuToOffset}=edge
  if(!free&&Math.max(gapX,gapY)<16&&(pinFrom||pinTo||moyuFromOffset!=null||moyuToOffset!=null)){
    const p=anchor(a,pinFrom?edge.fromSide:fromSide,edge.moyuFromOffset)
    const q=anchor(b,pinTo?edge.toSide:toSide,edge.moyuToOffset)
    const buried=([x,y,dx,dy],node)=>crosses(rect(node,1),[[x,y],[x+dx*16,y+dy*16]])
    if((p[0]===q[0]&&p[1]===q[1])||buried(p,b)||buried(q,a)){
      pinFrom=pinTo=false
      moyuFromOffset=moyuToOffset=undefined
    }
  }
  return {
    id:edge.id,fromNode:a.id,toNode:b.id,moyuRoute:free?'curve':'elbow',
    fromSide:pinFrom?edge.fromSide:fromSide,
    toSide:pinTo?edge.toSide:toSide,
    moyuFromOffset,moyuToOffset,
  }
}

// The board router distributes parallel wires on the bounding rectangle.
// Extend the stubs along the wire axis to meet the actual node outline.
function terminal(node,side,point){
  const [x,y]=point
  if(node.moyuLogic==='decision'||node.moyuLogic==='topic'){
    const horizontal=isHorizontal(side)
    const a=(horizontal?node.width:node.height)/2,b=(horizontal?node.height:node.width)/2
    const distance=Math.abs(horizontal?y-cy(node):x-cx(node))
    const r=Math.min(a,b),offset=Math.max(0,distance-b+r)
    const depth=node.moyuLogic==='decision'?a*(1-distance/b):a-r+Math.sqrt(Math.max(0,r*r-offset*offset))
    return horizontal?[cx(node)+(side==='left'?-depth:depth),y]:[x,cy(node)+(side==='top'?-depth:depth)]
  }
  if(node.moyuLogic!=='input')return [x,y]
  const r=Math.min(node.width,node.height)/2
  const reach=d=>Math.sqrt(Math.max(0,r*r-d*d))
  return isHorizontal(side) ? [cx(node)+(side==='left'?-1:1)*reach(y-cy(node)),y] :
    [x,cy(node)+(side==='top'?-1:1)*reach(x-cx(node))]
}

// The cubic returned by layoutEdges exposes the vectors from its control
// points to each endpoint. Sample it for caption clearance without DOM APIs.
function curvePoints({start:a,end:b}){
  return Array.from({length:13},(_,i)=>{
    const t=i/12,s=1-t,f=t*t*(3-2*t)
    return [0,1].map(j=>a[j]+(b[j]-a[j])*f-3*s*t*(s*a[j+2]+t*b[j+2]))
  })
}

function singleTurn(start,end,horizontal,obstacles){
  const [x,y,dx,dy]=start,[u,v,ex,ey]=end
  const corner=horizontal?[u,y]:[x,v]
  const a=start.slice(0,2),b=end.slice(0,2)
  const segments=[[a,corner],[corner,b]]
  const first=Math.abs(corner[0]-x)+Math.abs(corner[1]-y)
  const last=Math.abs(corner[0]-u)+Math.abs(corner[1]-v)
  if(Math.min(first,last)<20 || dx*(x-u)+dy*(y-v)<=0 || ex*(u-x)+ey*(v-y)<=0)return
  if(obstacles.some(box=>segments.some(seg=>crosses(box,seg))))return
  return circuitPath([a,corner,b])
}

// Circuit strokes, arrow directions, layout scoring and hit targets must all
// describe the same polyline. Never reuse the board router’s rounded SVG path.
function circuitPath(points){
  const vertices=[]
  function append(p){
    const a=vertices.at(-2),b=vertices.at(-1)
    if(b&&b[0]===p[0]&&b[1]===p[1])return
    if(a&&((a[0]===b[0]&&p[0]===b[0])||(a[1]===b[1]&&p[1]===b[1]))){
      vertices.pop()
      if(a[0]===p[0]&&a[1]===p[1])return
    }
    vertices.push(p)
  }
  for(const p of points){
    const prev=vertices.at(-1)
    // Enforce the invariant even for a diagonal fallback from the shared router.
    if(prev&&prev[0]!==p[0]&&prev[1]!==p[1])append([p[0],prev[1]])
    append(p)
  }
  if(vertices.length<2)return null
  const segments=vertices.slice(1).map((p,i)=>[vertices[i],p])
  const d=vertices.map(([x,y],i)=>(i?'L ':'M ')+x+' '+y).join(' ')
  const dir=(a,b)=>[...a,a[0]-b[0],a[1]-b[1]]
  const start=dir(vertices[0],vertices[1]),end=dir(vertices.at(-1),vertices.at(-2))
  const [a,b]=segments[Math.floor(segments.length/2)]
  return {d,start,end,segments,x:(a[0]+b[0])/2,y:(a[1]+b[1])/2}
}

function connect(plan,wire,a,b,obstacles){
  const from=terminal(a,wire.fromSide,plan.start),to=terminal(b,wire.toSide,plan.end)
  const start=[...from,...plan.start.slice(2)],end=[...to,...plan.end.slice(2)]
  if(wire.moyuRoute==='elbow' && a!==b && isHorizontal(wire.fromSide)!==isHorizontal(wire.toSide)){
    const turn=singleTurn(start,end,isHorizontal(wire.fromSide),obstacles.filter(box=>box.id!==a.id&&box.id!==b.id))
    if(turn)return turn
  }
  // The generic router returns vertices for rounded paths. Its straight
  // and last-resort polyline paths only carry SVG move/line commands.
  const points=plan.segments ? [plan.segments[0][0],...plan.segments.map(([,q])=>q)] :
    /^M [L\d.eE+ -]+$/.test(plan.d) ? plan.d.slice(2).split(' L ').map(pair=>pair.split(' ').map(Number)) :
    wire.moyuRoute==='elbow' ? [plan.start.slice(0,2),plan.end.slice(0,2)] : curvePoints(plan)
  if(wire.moyuRoute==='elbow'){
    // Keep the port stubs when shortening a segment to a circular terminal.
    // A self-link with two identical pins has no length, so show an outer loop.
    const path=circuitPath([from,...points,to])
    if(path)return path
    const [x,y]=from
    const [,,dx,dy]=anchor(a,wire.fromSide)
    const step=(along,side)=>[x+dx*along-dy*side,y+dy*along+dx*side]
    return circuitPath([from,step(20,0),step(20,22),step(40,22),step(40,0),to])
  }
  points[0]=from
  points[points.length-1]=to
  const segments=points.slice(1).map((q,i)=>[points[i],q])
  let d=plan.d
  if(from[0]!==plan.start[0]||from[1]!==plan.start[1])d='M '+from.join(' ')+' L '+d.slice(2)
  if(to[0]!==plan.end[0]||to[1]!==plan.end[1])d+=' L '+to.join(' ')
  return {d,start,end,segments,x:plan.x,y:plan.y}
}

// Prefer the centre of a long horizontal run. Short freehand links can put a
// caption beside the wire rather than obscuring its arrow or a crossing.
function caption(raw,path,occupied,tracks){
  const chars=Array.from(raw.trim().replace(/\s+/g,' '))
  if(!chars.length)return
  // A clipped signal with its full tooltip is better than a missing caption.
  // Retry only when none of the collision-free positions fits the wider text.
  for(const limit of [25,12,8,5]){
    if(limit!==25&&chars.length<=limit)continue
    const text=chars.length>limit?chars.slice(0,limit-1).join('')+'…':chars.join('')
    const label=placeCaption(text,path,occupied,tracks)
    if(label)return label
  }
}
function placeCaption(text,path,occupied,tracks){
  const width=Math.ceil(Array.from(text).reduce((w,ch)=>w+(ch===' '?4:ch.charCodeAt(0)>255?14:9),14))
  const height=22
  const choices=[]
  if(path.d.includes(' C ')){
    // Slide the caption along the middle half of the curve before trying
    // either side. This keeps opposing arrows legible on a return path.
    for(const [i,[,point]] of path.segments.entries()){
      const distance=Math.abs((i+1)/path.segments.length-.5)
      if(distance<=.25)choices.push([...point,distance-1])
    }
  }
  for(const [[x,y],[u,v]] of path.segments){
    const horizontal=y===v,half=horizontal?width/2:height/2
    const room=(Math.abs(x-u)+Math.abs(y-v))/2-half
    const mx=(x+u)/2,my=(y+v)/2
    if(room>=13){
      choices.push([mx,my,horizontal?0:1])
      if(room>26){
        const offset=(room-13)*.75
        for(const sign of [-1,1])choices.push([mx+(horizontal?sign*offset:0),my+(horizontal?0:sign*offset),2])
      }
    }
    for(const sign of [-1,1])choices.push([mx+(horizontal?0:sign*(width/2+6)),my+(horizontal?sign*17:0),3])
  }
  for(const [x,y] of choices.sort((a,b)=>a[2]-b[2])){
    const box={left:x-width/2-3,right:x+width/2+3,top:y-height/2-3,bottom:y+height/2+3}
    if(occupied.some(r=>r.left<box.right&&r.right>box.left&&r.top<box.bottom&&r.bottom>box.top))continue
    if(tracks.some(t=>t.path!==path && crosses(box,t.segment)))continue
    occupied.push(box)
    return {x,y,text,width,height}
  }
}

export function logicRoutes(nodes,edges,mode='circuit'){
  const byId=new Map(nodes.map(n=>[n.id,n]))
  const wires=[],branches=[]
  for(const edge of edges){
    const from=byId.get(edge.fromNode),to=byId.get(edge.toNode)
    if(!from||!to)continue
    const wire=orient(edge,from,to,mode==='free')
    wires.push(wire)
    if(mode!=='free')branches.push({edge,wire,a:from,b:to})
  }
  const plans=layoutEdges(nodes,wires,branches.length?groupInputs(branches):undefined)
  const obstacles=nodes.map(n=>({id:n.id,...rect(n,12)}))
  const result=new Map(),tracks=[]
  for(const wire of wires){
    const plan=plans.get(wire.id)
    const path=connect(plan,wire,byId.get(wire.fromNode),byId.get(wire.toNode),obstacles)
    if(wire.arrowLimit!=null)path.arrowLimit=wire.arrowLimit
    for(const segment of path.segments)tracks.push({path,segment})
    result.set(wire.id,path)
  }
  const occupied=nodes.map(n=>rect(n,2))
  for(const edge of edges){
    const path=result.get(edge.id)
    if(!path||!edge.label)continue
    path.label=caption(edge.label,path,occupied,tracks)
    if(path.label){path.x=path.label.x;path.y=path.label.y}
  }
  return result
}
