import {cardBlocks,markdownLinks,pdfLinks} from './canvas.js'
import {positionedText} from './cardTitles.js'

// Nodes are replaced on edit. Keep long bodies out of the render path while panning.
const cached=new WeakMap()
function clean(value){
  if(typeof value!=='string')return ''
  return value.replace(/data:image\/[^,\s]+,[^\s)]+/gi,'').replace(/\s+/gu,' ').trim()
}
function searchable(node){
  if(!cached.has(node)){
    const fields=[node.text,node.label,node.moyuNote?.text,node.moyuTask?.title,
      ...positionedText(node).map(n=>n.text),...cardBlocks(node).map(b=>b.text),
      node.file,node.url,node.moyuWebUrl,...markdownLinks(node).map(link=>link.path),
      ...pdfLinks(node).map(link=>link.path)]
    cached.set(node,fields.map(clean).filter(Boolean))
  }
  return cached.get(node)
}

function excerpt(value,pattern,lead=9){
  const hit=pattern.exec(value)
  if(!hit)return null
  const end=hit.index+hit[0].length
  const before=Array.from(value.slice(Math.max(0,hit.index-20),hit.index)).slice(-lead).join('')
  const after=Array.from(value.slice(end,end+60)).slice(0,28).join('')
  return [(before.length<hit.index?'…':'')+before,hit[0],after+(end+after.length<value.length?'…':'')]
}

export function searchCards(entries,query){
  const term=query.trim().replace(/\s+/gu,' ')
  if(!term)return entries
  const pattern=new RegExp(term.replace(/[.*+?^$()|[\]{}\\]/g,'\\$&'),'iu')
  const titles=[],bodies=[]
  for(const entry of entries){
    const heading=excerpt(clean(entry.title),pattern,4)
    if(heading){titles.push({...entry,heading});continue}
    for(const value of searchable(entry.node)){
      const snippet=excerpt(value,pattern)
      if(snippet){bodies.push({...entry,snippet});break}
    }
  }
  return [...titles,...bodies]
}

// JSON Canvas defaults to an arrow at toNode. Reverse arrows and unmarked lines
// are common, and parallel edges should still give just one jump per card.
export function relatedCards(byId,edges,current){
  if(!byId.has(current))return []
  const neighbors=new Map()
  for(const edge of edges){
    const from=edge.fromNode===current
    if(!from&&edge.toNode!==current)continue
    const id=from?edge.toNode:edge.fromNode
    if(id===current||!byId.has(id))continue
    const item=neighbors.get(id)??{...byId.get(id),incoming:false,outgoing:false,labels:new Set()}
    const start=edge.fromEnd==='arrow',end=edge.toEnd!=='none'
    item.incoming ||= from?start:end
    item.outgoing ||= from?end:start
    const label=clean(edge.label)
    if(label)item.labels.add(label)
    neighbors.set(id,item)
  }
  return [...neighbors.values()].map(({incoming,outgoing,labels,...entry})=>({
    ...entry,caption:[...labels].join(' · '),
    direction:incoming?(outgoing?'both':'in'):(outgoing?'out':'none')
  }))
}
