import {t} from './i18n.js'
// Rank title matches first and retain source order for ties.
export function searchBoard(nodes,edges,query,unnamed=t("未命名卡片", "Untitled card")){
  const terms=query.toLocaleLowerCase().trim().split(/\s+/)
  const labels=new Map()
  for (const edge of edges) if (edge.label) {
    for(const id of [edge.fromNode,edge.toNode])labels.set(id,(labels.get(id)||'')+' '+edge.label)
  }
  const results=[]
  for(const node of nodes){
    const title=String(node.moyuTitle||node.label||node.file||node.url||String(node.text||'').split('\n',1)[0].replace(/^#+\s*/,'')||unnamed)
    const content=[node.text,node.file,node.moyuNote?.text,node.url,labels.get(node.id),
      ...(Array.isArray(node.moyuBlocks)?node.moyuBlocks:[]).map(block=>block?.text)].filter(Boolean).join(' ')
    const lower=title.toLocaleLowerCase(),body=content.toLocaleLowerCase()
    if(!terms.every(t=>lower.includes(t)||body.includes(t)))continue
    const where=body.indexOf(terms.find(t=>body.includes(t))||'')
    const snippet=content.slice(Math.max(0,where-14),where+90).replace(/\s+/g,' ')
    results.push({node,title,snippet,score:terms.filter(t=>lower.includes(t)).length})
  }
  return results.sort((a,b)=>b.score-a.score)
}

// Breadth-first layers tolerate cycles, disconnected notes and unequal sizes.
// Only selected geometry changes; order, IDs, metadata and links stay intact.
export function arrangeFlow(nodes,edges,ids){
  const cards=nodes.filter(n=>ids.has(n.id))
  if(cards.length<2||cards.some(n=>n.type==='group'))return nodes
  const outgoing=new Map(cards.map(n=>[n.id,[]])),incoming=new Set()
  for(const edge of edges){
    const flip=edge.fromEnd==='arrow'&&edge.toEnd==='none'
    const a=flip?edge.toNode:edge.fromNode,b=flip?edge.fromNode:edge.toNode
    if(!outgoing.has(a)||!outgoing.has(b)||a===b)continue
    outgoing.get(a).push(b)
    incoming.add(b)
  }
  const layers=new Map(),queue=[]
  const add=(id,col)=>{
    if(layers.has(id))return
    layers.set(id,col)
    queue.push(id)
  }
  cards.filter(n=>!incoming.has(n.id)).forEach(n=>add(n.id,0))
  let i=0
  function walk(){
    while(i<queue.length){
      const id=queue[i++]
      for(const b of outgoing.get(id))add(b,layers.get(id)+1)
    }
  }
  walk()
  for(const card of cards)if(!layers.has(card.id)){add(card.id,0);walk()}
  const columns=[]
  for(const n of cards)(columns[layers.get(n.id)]??=[]).push(n)
  const positions=new Map()
  let x=Math.min(...cards.map(n=>n.x))
  const top=Math.min(...cards.map(n=>n.y))
  for(const column of columns){
    let y=top
    for(const n of column.sort((a,b)=>a.y-b.y||a.x-b.x)){
      positions.set(n.id,{x,y})
      y+=n.height+76
    }
    x+=Math.max(...column.map(n=>n.width))+112
  }
  return nodes.map(n=>positions.has(n.id)?{...n,...positions.get(n.id)}:n)
}

// Only the rendered cards are filtered. Edges, search, export, gestures and undo
// continue to use the complete graph, including cards outside the current view.
export function visibleCards(nodes,view,viewport,pinned){
  if(nodes.length<100||!viewport.width||!viewport.height||view.k<=0)return nodes
  const margin=220/view.k+36
  const left=-view.x/view.k-margin,top=-view.y/view.k-margin
  const right=(viewport.width-view.x)/view.k+margin,bottom=(viewport.height-view.y)/view.k+margin
  return nodes.filter(n=>pinned.has(n.id)||
    (n.x<=right&&n.x+n.width>=left&&n.y<=bottom&&n.y+n.height>=top))
}
