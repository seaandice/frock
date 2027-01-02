// Geometry is in document units. Keep snap tolerances constant on screen.
export function bounds(a,b){
  return {left:Math.min(a.x,b.x),top:Math.min(a.y,b.y),right:Math.max(a.x,b.x),bottom:Math.max(a.y,b.y)}
}

export function corner(box,key){
  return {x:key.includes('w')?box.left:box.right,y:key.includes('n')?box.top:box.bottom}
}

export const opposite={nw:'se',ne:'sw',sw:'ne',se:'nw'}
const clamp=(n,min,max)=>Math.min(max,Math.max(min,n))
const vertical=edge=>edge==='left'||edge==='right'
export const frameRadius=b=>Math.min(6,(b.right-b.left)/2,(b.bottom-b.top)/2)

export function dockPoint(box,{edge,t}){
  const radius=frameRadius(box)
  const along=(a,b)=>clamp(a+(b-a)*t,a+radius,b-radius)
  return vertical(edge)?{x:box[edge],y:along(box.top,box.bottom)}:{x:along(box.left,box.right),y:box[edge]}
}

// Snap to the nearest edge projection, never to the whole interior. Store the
// edge-relative coordinate so a resize keeps the arrow attached.
export function nearestBorder(p,frames,scale=1){
  let distance=9/scale,found=null
  for(const [id,b] of frames){
    if(p.x<b.left-distance||p.x>b.right+distance||p.y<b.top-distance||p.y>b.bottom+distance)continue
    for(const edge of ['left','right','top','bottom']){
      const [value,a,z]=vertical(edge)?[p.y,b.top,b.bottom]:[p.x,b.left,b.right]
      if(z<=a)continue
      const t=clamp((value-a)/(z-a),0,1)
      const dock={id,edge,t}
      const q=dockPoint(b,dock)
      const delta=Math.hypot(q.x-p.x,q.y-p.y)
      if(delta<=distance){found=dock;distance=delta}
    }
  }
  return found
}

// A moving frame can align either edge or its centre. When resizing,
// snap only the moving corner and keep the opposite corner fixed.
export function alignFrame(origin,cursor,moving,frames,scale=1){
  const box=moving?{
    left:moving.left+cursor.x-origin.x,right:moving.right+cursor.x-origin.x,
    top:moving.top+cursor.y-origin.y,bottom:moving.bottom+cursor.y-origin.y
  }:bounds(origin,cursor)
  const guides=[]
  if(!frames?.size)return {box,guides}
  function align(axis,lo,hi,before,after){
    const handle=cursor[axis]<origin[axis]?lo:hi
    const values=moving?[box[lo],box[hi],(box[lo]+box[hi])/2]:[box[handle]]
    let best
    for(const other of frames.values()){
      const lines=[other[lo],other[hi],(other[lo]+other[hi])/2]
      for(const x of values)for(const at of lines){
        const delta=at-x
        if(Math.abs(delta)>5/scale||best&&Math.abs(delta)>=Math.abs(best.delta))continue
        best={at,delta,other}
      }
    }
    if(!best)return
    const {at,delta,other}=best
    if(moving){box[lo]+=delta;box[hi]+=delta}
    else box[handle]=at
    guides.push({axis,at,from:Math.min(box[before],other[before])-8,to:Math.max(box[after],other[after])+8})
  }
  align('x','left','right','top','bottom')
  align('y','top','bottom','left','right')
  return {box,guides}
}
