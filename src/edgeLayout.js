import {anchor,blockAnchor,connectionPath,edgeBend,edgeRoute,sides} from './canvas.js'
import {detour} from './edgeDetour.js'

const center=(node,axis)=>node[axis]+node[axis==='x'?'width':'height']/2
const same=(a,b)=>a[0]===b[0]&&a[1]===b[1]
const opposite={right:'left',left:'right',top:'bottom',bottom:'top'}
const portAxis=side=>side==='left'||side==='right'?'y':'x'

function facing(from,to){
  const dx=center(to,'x')-center(from,'x'),dy=center(to,'y')-center(from,'y')
  // Prefer the axis with a usable gap, even for unusually wide or tall cards.
  const gx=Math.abs(dx)-(from.width+to.width)/2,gy=Math.abs(dy)-(from.height+to.height)/2
  if(gx>=gy)return dx>=0?'right':'left'
  return dy>=0?'bottom':'top'
}

// Sort branches by their far endpoint so adjacent lines leave in the same
// order as the destination cards. Pinned offsets and hand-bent lines stay put.
function endpoints(byId,edges){
  const groups=new Map()
  function port(node,other,side,offset,fixed){
    const axis=portAxis(side)
    const pt={node,side,offset,fixed:fixed||Number.isFinite(offset),axis,delta:center(other,axis)-center(node,axis)}
    const key=node.id+':'+side
    if(!groups.has(key))groups.set(key,[])
    groups.get(key).push(pt)
    return pt
  }
  const wires=[]
  for(const edge of edges){
    const from=byId.get(edge.fromNode),to=byId.get(edge.toNode)
    if(!from||!to)continue
    const side=facing(from,to),bend=edgeBend(edge)
    const fixed=!!(bend.x||bend.y)
    const a=port(from,to,sides.includes(edge.fromSide)?edge.fromSide:side,edge.moyuFromOffset,fixed||!!edge.moyuFromBlock)
    const b=port(to,from,sides.includes(edge.toSide)?edge.toSide:opposite[side],edge.moyuToOffset,fixed)
    wires.push({edge,a,b,bend})
  }
  for(const list of groups.values()){
    const {axis,node}=list[0],extent=node[axis==='x'?'width':'height']
    const moving=list.filter(p=>!p.fixed).sort((a,b)=>a.delta-b.delta)
    const count=moving.length
    if(!count||list.length===1)continue
    const pins=list.filter(p=>p.fixed).map(p=>((p.offset??.5)-.5)*extent)
    const half=Math.max(0,extent/2-14)
    const middle=moving.findIndex(p=>Math.abs(p.delta)<1)
    const mid=middle>=0&&Math.abs(middle-(count-1)/2)<=1?middle:(count-1)/2
    const step=Math.min(24,half/Math.max(.5,mid,count-1-mid,(list.length-1)/2))
    for(let i=0;i<count;i++){
      let pos=(i-mid)*step
      if(pins.some(v=>Math.abs(v-pos)<step*.6)){
        const options=[pos-step*.65,pos+step*.65].filter(v=>Math.abs(v)<=half)
        pos=options.find(q=>pins.every(v=>Math.abs(q-v)>=step*.6))??pos
      }
      moving[i].offset=.5+pos/extent
    }
  }
  return wires
}

function rounded(points,radius){
  const pts=[]
  for(const point of points){
    const a=pts.at(-2),b=pts.at(-1)
    if(b&&same(b,point))continue
    if(a&&((a[0]===b[0]&&b[0]===point[0])||(a[1]===b[1]&&b[1]===point[1])))pts.pop()
    pts.push(point)
  }
  if(pts.length<3)return connectionPath(pts[0],pts.at(-1),'straight')
  const lengths=pts.slice(1).map(([x,y],i)=>Math.hypot(x-pts[i][0],y-pts[i][1]))
  const path=['M',...pts[0]]
  let best=-Infinity,mid,segments=[]
  for(let i=1;i<pts.length;i++){
    const a=pts[i-1],b=pts[i],c=pts[i+1]
    segments.push([a,b])
    const score=lengths[i-1]+(a[1]===b[1]?32:0)-(i===1||!c?22:0)
    if(score>best){
      best=score
      mid=[(a[0]+b[0])/2,(a[1]+b[1])/2]
    }
    if(!c){path.push('L',...b);break}
    const r=Math.min(radius,lengths[i-1]/2,lengths[i]/2)
    const near=(p,l)=>b.map((v,j)=>v+(p[j]-v)*r/l)
    path.push('L',...near(a,lengths[i-1]),'Q',...b,...near(c,lengths[i]))
  }
  const dir=(p,q)=>[...p,p[0]-q[0],p[1]-q[1]]
  return {d:path.join(' '),x:mid[0],y:mid[1],start:dir(pts[0],pts[1]),end:dir(pts.at(-1),pts.at(-2)),segments}
}

const rect=(n,pad,above=pad)=>({id:n.id,left:n.x-pad,right:n.x+n.width+pad,top:n.y-above,bottom:n.y+n.height+pad})
// Shorten the port stub in narrow gaps. Never discard a whole neighbouring
// card just because its clearance overlaps a port.
function escapePort([x,y,dx,dy],length,walls){
  for(const {node:n} of walls){
    if(dx&&y>=n.y&&y<=n.y+n.height){
      const gap=dx>0?n.x-x:x-n.x-n.width
      if(gap>=0)length=Math.min(length,gap/2)
    }else if(dy&&x>=n.x&&x<=n.x+n.width){
      const gap=dy>0?n.y-y:y-n.y-n.height
      if(gap>=0)length=Math.min(length,gap/2)
    }
  }
  return [x+length*dx,y+length*dy,length]
}
function leaveClear(r,[x,y]){
  if(x<=r.left||x>=r.right||y<=r.top||y>=r.bottom)return r
  const n=r.node
  if(x<=n.x)return {...r,left:x}
  if(x>=n.x+n.width)return {...r,right:x}
  if(y<=n.y)return {...r,top:y}
  if(y>=n.y+n.height)return {...r,bottom:y}
  return r
}
// An S curve is monotone on both axes when the two ports face one another.
// Test short bounding boxes so a card in an unused corner won't force a turn.
function curveSegments([x,y,dx,dy],[u,v],across){
  const h=Math.min(150,across*.48)
  const result=[]
  let a=[x,y]
  for(let i=1;i<=12;i++){
    const t=i/12,f=t*t*(3-2*t),g=3*t*(1-t)*(1-2*t)*h
    const b=[x+(u-x)*f+dx*g,y+(v-y)*f+dy*g]
    result.push([a,b])
    a=b
  }
  return result
}
function intersects(r,x,y,u,v){
  return r.left<Math.max(x,u)&&r.right>Math.min(x,u)&&r.top<Math.max(y,v)&&r.bottom>Math.min(y,v)
}
function route(wire,obstacles,tracks,circuitPivot){
  const {edge,a,b,bend}=wire
  const type=edgeRoute(edge)
  const target=anchor(b.node,b.side,b.offset)
  const block=edge.moyuFromBlock&&blockAnchor(a.node,edge.moyuFromBlock,target,edge.fromSide,edge.moyuFromOffset)
  const source=block||anchor(a.node,a.side,a.offset)
  const [x,y,dx,dy]=source,[u,v,tx,ty]=target
  if(type==='straight'||bend.x||bend.y)return connectionPath(source,target,type,bend)
  const across=(u-x)*dx+(v-y)*dy
  const facing=dx===-tx&&dy===-ty&&across>0
  const curve=facing&&type!=='elbow'&&x!==u&&y!==v?curveSegments(source,target,across):null
  // The bounding box of a fan-in wire often covers neighbouring inputs.
  // Test the actual three legs before falling back to the obstacle router.
  if(facing&&circuitPivot!=null){
    const p=circuitPivot
    const points=[[x,y],dx?[p,y]:[x,p],dx?[p,v]:[u,p],[u,v]]
    const blocked=obstacles.some(r=>r.id!==a.node.id&&r.id!==b.node.id&&
      points.slice(1).some(([i,j],k)=>intersects(r,...points[k],i,j)))
    if(!blocked)return rounded(points,11)
  }
  const blocked=facing&&obstacles.some(r=>r.id!==a.node.id&&r.id!==b.node.id&&
    intersects(r,x,y,u,v)&&(!curve||curve.some(([[px,py],[qx,qy]])=>intersects(r,px,py,qx,qy))))
  if(facing&&!blocked){
    if(x===u||y===v)return connectionPath(source,target,'straight')
    if(curve){
      tracks.push(...curve)
      return connectionPath(source,target,'auto')
    }
    const pivot=dx?(x+u)/2:(y+v)/2
    return rounded([[x,y],dx?[pivot,y]:[x,pivot],dx?[pivot,v]:[u,pivot],[u,v]],11)
  }
  // Leave each card along the normal, then use the free corridors between
  // cards. The small end stubs keep the last corner clear of the arrow.
  const stub=facing?Math.min(across/2,22):22
  const walls=obstacles.filter(r=>r.id!==a.node.id&&r.id!==b.node.id)
  const [sx,sy,first]=escapePort(source,stub,walls),[ex,ey,last]=escapePort(target,stub,walls)
  const start=[sx,sy],end=[ex,ey]
  const rects=walls.map(r=>leaveClear(leaveClear(r,start),end))
  if(!block&&a.node.type!=='group')rects.push(rect(a.node,Math.min(first,12)))
  if(b.node.type!=='group'&&a.node!==b.node)rects.push(rect(b.node,Math.min(last,12)))
  const region={left:Math.min(x,u)-130,right:Math.max(x,u)+130,top:Math.min(y,v)-130,bottom:Math.max(y,v)+130}
  const local=tracks.filter(([[px,py],[qx,qy]])=>intersects(region,px,py,qx,qy))
  const via=detour(start,end,rects,local)
  if(!via)return connectionPath(source,target,type,bend)
  return rounded([[x,y],...via,[u,v]],type==='elbow'?11:24)
}

function placeLabel(path,label,occupied){
  const chars=Array.from(label.trim().replace(/\s+/g,' '))
  if(!chars.length)return
  const text=chars.length>18?chars.slice(0,17).join('')+'…':chars.join('')
  const half=Array.from(text).reduce((w,c)=>w+(c.charCodeAt(0)>255?6.5:3.7),5)
  const candidates=[[path.x,path.y]]
  for(const [a,b] of path.segments||[])candidates.push([(a[0]+b[0])/2,(a[1]+b[1])/2])
  candidates.push([path.x,path.y-15],[path.x,path.y+15])
  for(const [x,y] of candidates){
    const box={left:x-half,right:x+half,top:y-10,bottom:y+10}
    if(occupied.some(r=>r.left<box.right&&r.right>box.left&&r.top<box.bottom&&r.bottom>box.top))continue
    occupied.push(box)
    return {x,y,text}
  }
  return {x:path.x,y:path.y,text}
}

export function layoutEdges(nodes,edges,circuitPivots){
  const byId=new Map(nodes.map(n=>[n.id,n]))
  const solid=nodes.filter(n=>n.type!=='group')
  const obstacles=solid.map(node=>({...rect(node,16,36),node}))
  const occupied=solid.map(n=>rect(n,3,29))
  const result=new Map(),tracks=[]
  const wires=endpoints(byId,edges)
  // Resolve short, local links before routing long ones past them.
  const span=({a,b})=>Math.abs(a.node.x-b.node.x)+Math.abs(a.node.y-b.node.y)
  for(const wire of wires.sort((a,b)=>span(a)-span(b))){
    const path=route(wire,obstacles,tracks,circuitPivots?.get(wire.edge.id))
    if(path.segments)tracks.push(...path.segments)
    else if(path.d.includes(' L '))tracks.push([path.start.slice(0,2),path.end.slice(0,2)])
    if(wire.edge.label)path.label=placeLabel(path,wire.edge.label,occupied)
    result.set(wire.edge.id,path)
  }
  return result
}
