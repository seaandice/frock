import { id } from '../canvas.js'
import {spacingFactor} from './drawingStandards.js'

const cardWidth = 240
const padX = 24
const padY = 34
const palette = ['1', '2', '3', '4', '5', '6']

export function canvasContext(doc, limit = 60) {
  return JSON.stringify(doc.nodes.filter(node => node.type === 'text' || node.type === 'group').slice(0, limit).map(node => ({
    id: node.id,
    title: node.type === 'group' ? node.label || '' : node.moyuTitle || '',
    text: node.type === 'text' ? (node.text || '').slice(0, 240) : undefined,
    x: node.x,
    y: node.y,
  })))
}

export function drawingPrompt(doc) {
  const existing = doc.nodes.length > 0
  return `你是一个白板助手。用户会给出指令，以及当前画布上的卡片（JSON 数组，含 id、title、text、x、y）。
请在已有卡片的基础上继续扩展：新增卡片，并用连线把新卡片接到合适的已有卡片或新卡片上。不要修改或删除已有卡片。${existing ? '' : '当前画布是空的，请直接围绕指令生成一组卡片。'}
只输出一个 JSON 对象，不要输出其他文字，也不要使用代码块：
{"summary":"一句话说明你做了什么","nodes":[{"id":"n1","title":"标题","text":"正文，可用 Markdown","color":"1"}],"edges":[{"from":"卡片 id","to":"卡片 id","label":"可选"}]}
要求：
- 新卡片的 id 用 n1、n2 这样的短名字，edges 里引用这些 id 或已有卡片的 id。
- color 只能填 "1" 到 "6"（红、橙、黄、绿、青、紫），可以省略。
- 一次生成 3 到 12 张卡片，每张卡片的 text 不超过 120 字。${existing ? '\n- 至少有一条连线接到已有卡片上。' : ''}`
}

export function parsePlan(reply) {
  const start = reply.indexOf('{')
  const end = reply.lastIndexOf('}')
  if (start < 0 || end <= start) return null
  let data
  try {
    data = JSON.parse(reply.slice(start, end + 1))
  } catch {
    return null
  }
  if (!data || typeof data !== 'object' || !Array.isArray(data.nodes)) return null
  const seen = new Set()
  const nodes = data.nodes.flatMap(node => {
    if (!node || typeof node.id !== 'string' || typeof node.text !== 'string' || !node.id || seen.has(node.id)) return []
    seen.add(node.id)
    return [{
      id: node.id,
      title: typeof node.title === 'string' ? node.title.trim() : '',
      text: node.text.trim(),
      color: palette.includes(node.color) ? node.color : undefined,
    }]
  }).filter(node => node.text)
  if (!nodes.length) return null
  const edges = Array.isArray(data.edges) ? data.edges.flatMap(edge => {
    if (!edge || typeof edge.from !== 'string' || typeof edge.to !== 'string') return []
    return [{ from: edge.from, to: edge.to, label: typeof edge.label === 'string' && edge.label ? edge.label : undefined }]
  }) : []
  return { summary: typeof data.summary === 'string' ? data.summary : '', nodes, edges }
}

function cardHeight(item) {
  const lines = Math.max(1, Math.ceil((item.title.length + item.text.length) / 15)) + (item.text.match(/\n/g)?.length ?? 0)
  return Math.min(340, Math.max(140, 96 + lines * 20))
}

function sameColumn(node, x) {
  return x < node.x + node.width + padX && x + cardWidth + padX > node.x
}

function overlaps(node, x, y, height) {
  return sameColumn(node,x) && y < node.y + node.height + padY && y + height + padY > node.y
}

export function applyPlan(doc, plan, spacing) {
  const factor = spacingFactor(spacing)
  // Match the board renderer's 18-character captions and reserve a title
  // strip above each card. Siblings share a column even with long labels.
  const labelWidth = label => Array.from(label||'').slice(0,18)
    .reduce((w,c)=>w+(c.charCodeAt(0)>255?13:7.4),10)
  const gapX = Math.round(Math.max(96,...plan.edges.map(e=>labelWidth(e.label)+24))*factor)
  const gapY = Math.round(44*factor)
  const existing = new Map(doc.nodes.map(node => [node.id, node]))
  const planIds = new Set(plan.nodes.map(item => item.id))
  const parents = new Map()
  for (const {from,to} of plan.edges) {
    if (!parents.has(to)) parents.set(to, [])
    parents.get(to).push(from)
  }
  const upstream = id => parents.get(id) || []

  // Parents have to be placed before their children so a child can sit next to them.
  const ready = [...plan.nodes]
  const placed = new Set(doc.nodes.map(node => node.id))
  const order = []
  while (ready.length) {
    // Wait for every incoming branch before positioning a merge. If only
    // cycles remain, advance from an already placed neighbor when possible.
    let index = ready.findIndex(item => upstream(item.id).every(id=>placed.has(id)||!planIds.has(id)))
    if (index<0) index = ready.findIndex(item=>upstream(item.id).some(id=>placed.has(id)))
    order.push(ready.splice(index >= 0 ? index : 0, 1)[0])
    placed.add(order.at(-1).id)
  }

  const occupied = [...doc.nodes]
  const created = new Map()
  const nextY = new Map()
  const roots = {x:doc.nodes.reduce((right,n)=>Math.max(right,n.x+n.width),0)+gapX,
    y:doc.nodes.length ? doc.nodes.reduce((top,n)=>Math.min(top,n.y),Infinity) : 0}
  const branches = new Map()
  const nodes = []
  for (const item of order) {
    const sources = upstream(item.id).map(id=>existing.get(id) ?? created.get(id)).filter(Boolean)
    const height = cardHeight(item)
    const parent = sources.reduce((far,n)=>!far||n.x+n.width>far.x+far.width?n:far,null)
    const key = parent || roots
    const x = parent ? parent.x+parent.width+gapX : roots.x
    let y = parent ? parent.y : roots.y
    if (sources.length>1) {
      const centers = sources.map(n=>n.y+n.height/2)
      y = Math.round((Math.min(...centers)+Math.max(...centers)-height)/2)
    }
    y = Math.max(y,nextY.get(key) ?? y)
    // One downward sweep also works for columns taller than 400 cards.
    const column = occupied.filter(n=>sameColumn(n,x)).sort((a,b)=>a.y-b.y)
    for (const hit of column) {
      if (hit.y>=y+height+padY) break
      if (y<hit.y+hit.height+padY) y=hit.y+hit.height+gapY
    }
    const node = {
      id: id(), type: 'text', x: Math.round(x), y: Math.round(y), width: cardWidth, height,
      text: item.text, moyuTitle: item.title,
    }
    if (item.color) node.color = item.color
    if (plan.tasks) node.moyuTask = {}
    if (sources.length===1) {
      if (!branches.has(parent)) branches.set(parent,[])
      branches.get(parent).push(node)
    }
    created.set(item.id, node)
    occupied.push(node)
    nodes.push(node)
    nextY.set(key, y + height + gapY)
  }

  // Center new branch points where space permits. Existing cards stay put.
  for (const parent of nodes) {
    const children=branches.get(parent)
    if (!children||children.length<2) continue
    const last=children.at(-1)
    const y=Math.round((children[0].y+last.y+last.height-parent.height)/2)
    if (!occupied.some(n=>n!==parent&&overlaps(n,parent.x,y,parent.height))) parent.y=y
  }

  const edges = []
  for (const edge of plan.edges) {
    const from = existing.get(edge.from) ?? created.get(edge.from)
    const to = existing.get(edge.to) ?? created.get(edge.to)
    if (!from || !to || from.id === to.id) continue
    if (doc.edges.some(current => current.fromNode === from.id && current.toNode === to.id)) continue
    const item = { id: id(), fromNode: from.id, toNode: to.id, toEnd: 'arrow', moyuRoute: 'curve' }
    if (edge.label) item.label = edge.label
    if (to.x >= from.x + from.width) Object.assign(item, { fromSide: 'right', toSide: 'left' })
    else if (from.x >= to.x + to.width) Object.assign(item, { fromSide: 'left', toSide: 'right' })
    edges.push(item)
  }

  return { doc: { ...doc, nodes: [...doc.nodes, ...nodes], edges: [...doc.edges, ...edges] }, added: { nodes, edges } }
}
