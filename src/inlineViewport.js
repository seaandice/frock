// DOM coordinates include the Markdown reader's zoom. Canvas coordinates do not.
export function localPointer(stage, clientX, clientY) {
  const box=stage.getBoundingClientRect()
  const scaleX=box.width?stage.clientWidth/box.width:1
  const scaleY=box.height?stage.clientHeight/box.height:1
  return { x:(clientX-box.left)*scaleX, y:(clientY-box.top)*scaleY, scaleX, scaleY }
}

export function zoomAt(view, scale, x, y) {
  if(!Number.isFinite(scale)||scale<=0)return view
  const k=Math.max(.02,Math.min(5,view.k*scale))
  if(k===view.k)return view
  return {k,x:x-(x-view.x)*k/view.k,y:y-(y-view.y)*k/view.k}
}

export function fitNodes(nodes, width, height, maxScale=1.25){
  if(!nodes.length)return {x:0,y:0,k:1}
  let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity
  for(const n of nodes){
    left=Math.min(left,n.x)
    right=Math.max(right,n.x+n.width)
    top=Math.min(top,n.y)
    bottom=Math.max(bottom,n.y+n.height)
  }
  const k=Math.max(.02,Math.min(maxScale,(width-36)/(right-left),(height-36)/(bottom-top)))
  return {k,x:(width-(left+right)*k)/2,y:(height-(top+bottom)*k)/2}
}

export function enclosedNodes(frame,nodes) {
  if(frame.type!=='group')return []
  return nodes.filter(n=>n.id!==frame.id&&n.x>=frame.x&&n.y>=frame.y
    &&n.x+n.width<=frame.x+frame.width&&n.y+n.height<=frame.y+frame.height)
}

// Leave card metadata, connection IDs, and linked document paths intact.
export function moveNodes(doc,node,children,dx,dy){
  if(!dx&&!dy)return doc
  const moving=new Set([node.id,...children.map(child=>child.id)])
  return {...doc,nodes:doc.nodes.map(n=>moving.has(n.id)?{...n,x:n.x+dx,y:n.y+dy}:n)}
}
