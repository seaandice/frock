import {t} from './i18n.js'
import {id} from './canvas.js'
import {fitNodes} from './inlineViewport.js'
import {boundsOf,freeCardPosition} from './boardGeometry.js'
import {logicMode,makeLogicNode} from './logicModel.js'

export const roles={get input(){return t('输入','Input')},get gate(){return t('逻辑门','Logic gate')},get output(){return t('输出','Output')}}
export const freeRoles={get topic(){return t('主题','Topic')},get step(){return t('步骤','Step')},get decision(){return t('判断','Decision')}}
const allRoles=new Set([...Object.keys(roles),...Object.keys(freeRoles)])
export const roleOf=node=>allRoles.has(node?.moyuLogic)?node.moyuLogic:'gate'
export const nodeName=node=>node.moyuTitle||node.text||node.file||node.url||node.label||roles[roleOf(node)]||freeRoles[roleOf(node)]

export function fitLogic(nodes,w,h){
  const vertical=Math.min(58,h*.18),horizontal=Math.min(24,w*.06)
  const fit=fitNodes(nodes,Math.max(72,w-2*horizontal),Math.max(80,h-2*vertical))
  return {...fit,x:fit.x+horizontal,y:fit.y+vertical}
}

export function placeNode(doc,kind,text,point) {
  const node=makeLogicNode(kind,text,0,0)
  const intended={...node,x:Math.round(point.x-node.width/2),y:Math.round(point.y-node.height/2)}
  const placed={...intended,...freeCardPosition(doc.nodes,intended)}
  return {...doc,nodes:[...doc.nodes,placed]}
}

export function renameNode(node,kind,text) {
  const renamed=node.moyuTitle?{...node,moyuTitle:text}:{...node,text}
  if(roleOf(node)===kind)return renamed
  const {width,height,color}=makeLogicNode(kind,text,0,0)
  return {...renamed,moyuLogic:kind,width,height,color,
    x:Math.round(node.x+(node.width-width)/2),y:Math.round(node.y+(node.height-height)/2)}
}

// A pasted graph can use the same IDs as a previous import. Keep edits additive
// and remap both ends of every wire together, without reflowing existing work.
export function appendLogic(doc,graph) {
  if(logicMode(doc)!==logicMode(graph))throw new Error(t('请选择与当前模式一致的逻辑图','Select a diagram for the current mode'))
  if(!doc.nodes.length)return {...doc,nodes:graph.nodes,edges:graph.edges}
  const box=boundsOf(doc.nodes),bounds=boundsOf(graph.nodes)
  const dx=box.x+box.width+120-bounds.x,dy=box.y-bounds.y
  const keys=new Map(graph.nodes.map(n=>[n.id,id()]))
  const nodes=graph.nodes.map(n=>({...n,id:keys.get(n.id),x:n.x+dx,y:n.y+dy}))
  const edges=graph.edges.map(e=>({...e,id:id(),fromNode:keys.get(e.fromNode),toNode:keys.get(e.toNode)}))
  return {...doc,nodes:doc.nodes.concat(nodes),edges:doc.edges.concat(edges)}
}

export function removeLogic(doc,selection) {
  if(selection?.edge)return {...doc,edges:doc.edges.filter(e=>e.id!==selection.edge)}
  if(!selection?.node)return doc
  const key=selection.node
  return {...doc,nodes:doc.nodes.filter(n=>n.id!==key),
    edges:doc.edges.filter(e=>e.fromNode!==key&&e.toNode!==key)}
}
