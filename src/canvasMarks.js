import {localPointer} from './inlineViewport.js'

export function canvasMarks(doc){
  if(!Array.isArray(doc?.frockMarks))return []
  return doc.frockMarks.filter(m=>typeof m?.id==='string'&&m.id&&
    (m.kind==='question'||m.kind==='underline'&&m.y1===m.y2)&&
    [m.x1,m.y1,m.x2,m.y2].every(n=>Number.isFinite(n)&&Math.abs(n)<=Number.MAX_SAFE_INTEGER))
}

// Fit free lines alongside cards without turning annotations into editable cards.
export function canvasExtents(doc){
  if(!doc.frockMarks?.length||doc.moyuDiagram==='logic')return doc.nodes
  return doc.nodes.concat(canvasMarks(doc).map(({x1,y1,x2,y2})=>({
    x:Math.min(x1,x2)-4,y:Math.min(y1,y2)-4,width:Math.abs(x2-x1)+8,height:Math.abs(y2-y1)+8,
  })))
}

export function markPoint(stage,view,{clientX,clientY}){
  const {x,y}=localPointer(stage,clientX,clientY)
  return {x:(x-view.x)/view.k,y:(y-view.y)/view.k}
}

export function stretchMark(mark,{x,y},endpoint='end'){
  if(mark.kind==='underline')y=mark.y1
  return endpoint==='start'?{...mark,x1:x,y1:y}:{...mark,x2:x,y2:y}
}

export function projectMark({x1,x2,y1,y2},{x,y,k}){
  return {x1:x+x1*k,y1:y+y1*k,x2:x+x2*k,y2:y+y2*k}
}

// Only replace the chosen object. Keep unfamiliar entries from other versions intact.
export function updateMark(doc,original,next){
  const items=Array.isArray(doc.frockMarks)?doc.frockMarks:[]
  const frockMarks=!original?[...items,next]:next?items.map(m=>m===original?next:m):items.filter(m=>m!==original)
  return {...doc,frockMarks}
}
