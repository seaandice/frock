import {id} from './canvas.js'

export const MIN_SCALE=.03,MAX_SCALE=5

export function zoomFrom(view,scale,cx,cy){
  const k=Math.min(MAX_SCALE,Math.max(MIN_SCALE,scale))
  const ratio=k/view.k
  return {k,x:cx-(cx-view.x)*ratio,y:cy-(cy-view.y)*ratio}
}

export function gridStep(k){
  // Coarsen the grid instead of turning the sheet into a solid tint at small scales.
  return 24*k*Math.pow(2,-Math.round(Math.log2(k)))
}

// A toolbar insertion may start on an occupied spot. Find the nearest gap
// on the same row or column, keeping space for the title above each card.
export function freeCardPosition(nodes,card){
  const occupied=nodes.filter(n=>n.type!=='group')
  const {x,y,width,height}=card
  function gap(ranges,start){
    let lo=start,hi=start
    ranges.sort((a,b)=>a[0]-b[0])
    for(const [left,right] of ranges)if(left<hi&&hi<right)hi=right
    for(const [left,right] of ranges.reverse())if(left<lo&&lo<right)lo=left
    return hi-start<=start-lo?hi:lo
  }
  const row=[],col=[]
  for(const n of occupied){
    const l=Math.floor(n.x-width-32),r=Math.ceil(n.x+n.width+32)
    const t=Math.floor(n.y-height-54),b=Math.ceil(n.y+n.height+54)
    if(y>t&&y<b)row.push([l,r])
    if(x>l&&x<r)col.push([t,b])
  }
  const left=gap(row,x),top=gap(col,y)
  return Math.abs(left-x)<=Math.abs(top-y)?{x:left,y}:{x,y:top}
}

export function boundsOf(nodes){
  let x=Infinity,y=Infinity,r=-Infinity,b=-Infinity
  for(const item of nodes){
    x=Math.min(x,item.x)
    y=Math.min(y,item.y)
    r=Math.max(r,item.x+item.width)
    b=Math.max(b,item.y+item.height)
  }
  return {x,y,width:r-x,height:b-y}
}

// Keep fitted content clear of the tool rail, including in compact split panes.
export function railWidth(w,h){
  return w>=520&&h>=458?60:0
}

export function groupBounds(items){
  const b=boundsOf(items)
  return {x:b.x-28,y:b.y-56,width:b.width+56,height:b.height+84}
}

export function frameView(w,h,nodes,focus=false){
  if(!nodes.length)return {x:30,y:36,k:1}
  const box=boundsOf(nodes)
  const rail=railWidth(w,h)
  const top=rail?70:focus?119:76,bottom=72
  const k=Math.max(MIN_SCALE,Math.min(focus?2:1.25,
    (w-rail-Math.min(rail?64:96,w*.16))/box.width,(h-top-bottom)/(box.height+34)))
  return {k,x:(w+rail-box.width*k)/2-box.x*k,y:(h+top-bottom-(box.height+34)*k)/2-(box.y-34)*k}
}

export function marqueeBounds({start,x,y}){
  return {x:start.x+Math.min(x,0),y:start.y+Math.min(y,0),width:Math.abs(x),height:Math.abs(y)}
}

function contains(box,item){
  return item.x>=box.x&&item.y>=box.y&&item.x+item.width<=box.x+box.width&&item.y+item.height<=box.y+box.height
}

export function intersecting(nodes,box){
  return nodes.filter(n=>n.type==='group'?contains(box,n):n.x<box.x+box.width&&n.x+n.width>box.x&&
    n.y<box.y+box.height&&n.y+n.height>box.y).map(n=>n.id)
}

export function movingIds(nodes,selection){
  const ids=new Set(selection)
  const groups=nodes.filter(n=>ids.has(n.id)&&n.type==='group')
  if(groups.length)for(const n of nodes)if(groups.some(g=>contains(g,n)))ids.add(n.id)
  return ids
}

export function selectionFor(ids){
  const list=[...new Set(ids)]
  if(!list.length)return null
  return list.length===1?{type:'node',id:list[0]}:{type:'many',ids:list}
}

export function copySelection(doc,selected,offset){
  const ids=movingIds(doc.nodes,selected)
  const copies=new Map()
  const nodes=doc.nodes.filter(n=>ids.has(n.id)).map(node=>{
    const next=id()
    copies.set(node.id,next)
    return {...node,id:next,x:node.x+offset,y:node.y+offset}
  })
  const edges=doc.edges.filter(e=>copies.has(e.fromNode)&&copies.has(e.toNode))
    .map(e=>({...e,id:id(),fromNode:copies.get(e.fromNode),toNode:copies.get(e.toNode)}))
  return {
    doc:{...doc,nodes:[...doc.nodes,...nodes],edges:[...doc.edges,...edges]},
    selected:selectionFor([...selected].map(key=>copies.get(key)).filter(Boolean))
  }
}

// Layout changes coordinates only. Keep document order, IDs, custom data and links intact.
export function arrange(nodes,ids,action){
  const selected=nodes.filter(n=>ids.has(n.id))
  if(selected.length<2||selected.some(n=>n.type==='group'))return nodes
  const box=boundsOf(selected)
  const updates=new Map()
  if(action==='grid'){
    const cols=Math.ceil(Math.sqrt(selected.length))
    const stride=Math.max(...selected.map(n=>n.width))+52
    const sorted=selected.sort((a,b)=>a.y-b.y||a.x-b.x)
    let y=box.y
    for(let i=0;i<sorted.length;i+=cols){
      const row=sorted.slice(i,i+cols).sort((a,b)=>a.x-b.x)
      row.forEach((n,j)=>updates.set(n.id,{x:box.x+stride*j,y}))
      y+=Math.max(...row.map(n=>n.height))+76
    }
  }else{
    const vertical=action==='top'||action==='column'
    const axis=vertical?'y':'x',size=vertical?'height':'width'
    const spacing=action==='row'||action==='column'
    const occupied=selected.reduce((s,n)=>s+n[size],0)
    const gap=Math.max(vertical?56:32,(box[size]-occupied)/(selected.length-1))
    let start=box[axis]
    for(const n of selected.sort((a,b)=>a[axis]-b[axis])){
      updates.set(n.id,{[axis]:Math.round(start)})
      if(spacing)start+=n[size]+gap
    }
  }
  return nodes.map(n=>updates.has(n.id)?{...n,...updates.get(n.id)}:n)
}

export function mapProjection(nodes,view,w,h,width,height){
  const viewport={x:-view.x/view.k,y:-view.y/view.k,width:w/view.k,height:h/view.k}
  const rect=boundsOf([...nodes,viewport])
  const scale=Math.min((width-20)/rect.width,(height-20)/rect.height)
  return {scale,left:(width-rect.width*scale)/2-rect.x*scale,top:(height-rect.height*scale)/2-rect.y*scale}
}

export function mapCenter(projection,x,y,k,w,h){
  return {k,x:w/2-(x-projection.left)*k/projection.scale,y:h/2-(y-projection.top)*k/projection.scale}
}
