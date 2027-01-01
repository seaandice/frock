import {t} from './i18n.js'
import { manualTaskTitle, markdownHeading } from './cardTitles.js'

export const colors = ['', '1', '2', '3', '4', '5', '6']
export const palette = ['#d96858', '#dc8e52', '#d2a445', '#679976', '#4e9a9b', '#8775b6']
// 取色器需要十六进制值，所以这两项和 index.css 里的 --card-tone、--edge-tone 保持一致。
export const defaultCardTone = '#9a9a9a'
export const defaultEdgeTone = '#4a4a4a'

export function colorOf(value) {
  return palette[colors.indexOf(value) - 1] || (/^#[0-9a-f]{6}$/i.test(value || '') ? value : undefined)
}

function uniqueDocumentLinks(links) {
  if (!Array.isArray(links)) return []
  const seen = new Set()
  return links.filter(link => {
    if (typeof link?.path !== 'string' || !link.path || seen.has(link.path)) return false
    seen.add(link.path)
    return true
  })
}

export function pdfLinks(node) {
  return uniqueDocumentLinks(node.moyuPdfLinks)
}

export function markdownLinks(node) {
  if (Array.isArray(node.moyuMarkdownLinks)) return uniqueDocumentLinks(node.moyuMarkdownLinks)
  if (typeof node.moyuMarkdown !== 'string' || !node.moyuMarkdown) return []
  return [{ path: node.moyuMarkdown, size: node.moyuMarkdownSize, height: node.moyuMarkdownHeight }]
}

export function id() {
  return Array.from(crypto.getRandomValues(new Uint8Array(8)), byte => byte.toString(16).padStart(2, '0')).join('')
}

export function parseCanvas(value) {
  const doc = typeof value === 'string' ? JSON.parse(value) : value
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) throw new Error(t("需要一个 JSON 对象", "Expected a JSON object"))
  const { nodes = [], edges = [] } = doc
  if (!Array.isArray(nodes) || !Array.isArray(edges)) throw new Error(t("卡片和连线必须是数组", "Cards and connections must be arrays"))
  const nodeIds = new Set()
  for (const node of nodes) {
    if (!node || typeof node.id !== 'string' || !node.id || nodeIds.has(node.id) ||
      ![node.x, node.y, node.width, node.height].every(Number.isSafeInteger) || node.width <= 0 || node.height <= 0 ||
      !['text', 'group', 'file', 'link'].includes(node.type) ||
      (node.type === 'text' && typeof node.text !== 'string') ||
      (node.type === 'file' && typeof node.file !== 'string') ||
      (node.type === 'link' && typeof node.url !== 'string') ||
      (node.label !== undefined && typeof node.label !== 'string')) throw new Error(t("卡片数据无效", "Invalid card data"))
    nodeIds.add(node.id)
  }
  const edgeIds = new Set()
  for (const edge of edges) {
    if (!edge || typeof edge.id !== 'string' || !edge.id || edgeIds.has(edge.id) ||
      !nodeIds.has(edge.fromNode) || !nodeIds.has(edge.toNode) ||
      (edge.label !== undefined && typeof edge.label !== 'string')) throw new Error(t("连线数据无效", "Invalid connection data"))
    edgeIds.add(edge.id)
  }
  return { ...doc, nodes: nodes.map(node => node.type === 'text' && typeof node.moyuTitle !== 'string'
    ? { ...node, moyuTitle: markdownHeading(node) || manualTaskTitle(node) } : node), edges }
}

const card = (id, x, y, width, height, color, text) => ({ id, type: 'text', x, y, width, height, color, text })
const edge = (id, fromNode, toNode, fromSide, toSide, label) => ({ id, fromNode, toNode, fromSide, toSide, label })

export const example = {
  nodes: [
    { id: 'group', type: 'group', x: 350, y: 44, width: 300, height: 432, label: '研究与整理', color: '4' },
    card('start', 26, 143, 228, 181, '2', '# 想法从哪里开始？\n把零散的灵感放在一起，看看它们之间有哪些联系。\n\n双击卡片即可编辑。'),
    card('collect', 380, 86, 240, 150, '4', '# 收集素材\n• 记录值得追问的问题\n• 整理阅读和访谈摘录'),
    card('sort', 380, 292, 240, 148, '5', '# 梳理线索\n把相关内容放在一起，标出还需要验证的地方。'),
    card('next', 747, 218, 223, 149, '6', '# 下一步\n选一条最清晰的线索，写下一个今天就能开始的行动。'),
  ],
  edges: [
    edge('a', 'start', 'collect', 'right', 'left', '拆解'),
    edge('b', 'collect', 'sort', 'bottom', 'top', ''),
    edge('c', 'sort', 'next', 'right', 'left', '形成行动'),
  ],
}

export const sides = ['top', 'right', 'bottom', 'left']

export function cardBlocks(node) {
  return node.type !== 'group' && Array.isArray(node.moyuBlocks) ? node.moyuBlocks.filter(block =>
    typeof block?.id === 'string' && Number.isFinite(block.x) && Number.isFinite(block.y)) : []
}

const blockInset = node => Math.min(4, Math.floor((Math.min(node.width, node.height) - 1) / 2))
const clamp = (value, minimum, maximum) => Math.max(minimum, Math.min(maximum, value))

export function blockBounds(node, block) {
  const inset = blockInset(node)
  const availableWidth = node.width - 2 * inset
  const availableHeight = node.height - 2 * inset
  const defaultSize = Math.min(22, availableWidth, availableHeight)
  const width = Number.isFinite(block.width) ? clamp(block.width, 1, availableWidth) : defaultSize
  const height = Number.isFinite(block.height) ? clamp(block.height, 1, availableHeight) : defaultSize
  return {
    x: clamp(block.x, inset, node.width - inset - width),
    y: clamp(block.y, inset, node.height - inset - height),
    width,
    height,
  }
}

export function resizeBlockBounds(node, bounds, [horizontal, vertical], dx, dy) {
  const inset = blockInset(node)
  let { x, y, width, height } = bounds
  const right = x + width
  const bottom = y + height
  const minWidth = Math.min(8, width)
  const minHeight = Math.min(8, height)
  if (horizontal < 0) {
    x = clamp(x + dx, inset, right - minWidth)
    width = right - x
  } else if (horizontal > 0) {
    width = clamp(width + dx, minWidth, node.width - inset - x)
  }
  if (vertical < 0) {
    y = clamp(y + dy, inset, bottom - minHeight)
    height = bottom - y
  } else if (vertical > 0) {
    height = clamp(height + dy, minHeight, node.height - inset - y)
  }
  return { x, y, width, height }
}

export function blockAnchor(node, blockId, [x, y], fixedSide, offset) {
  const block = cardBlocks(node).find(item => item.id === blockId)
  if (!block) return null
  const bounds = blockBounds(node, block)
  bounds.x += node.x
  bounds.y += node.y
  if (sides.includes(fixedSide)) return anchor(bounds, fixedSide, offset)
  const dx = x - bounds.x - bounds.width / 2
  const dy = y - bounds.y - bounds.height / 2
  const side = Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 'right' : 'left') : (dy >= 0 ? 'bottom' : 'top')
  return anchor(bounds, side)
}

export function anchor(node, side, offset) {
  const ratio = Number.isFinite(offset) && offset >= 0 && offset <= 1 ? offset : 0.5
  const x = node.x + node.width * ratio
  const y = node.y + node.height * ratio
  if (side === 'top') return [x, node.y, 0, -1]
  if (side === 'bottom') return [x, node.y + node.height, 0, 1]
  if (side === 'left') return [node.x, y, -1, 0]
  return [node.x + node.width, y, 1, 0]
}

export function boundaryPoint(node, [x, y]) {
  const horizontal = Math.max(0, Math.min(1, (x - node.x) / node.width))
  const vertical = Math.max(0, Math.min(1, (y - node.y) / node.height))
  return sides.map(side => {
    const offset = side === 'top' || side === 'bottom' ? horizontal : vertical
    const [left, top] = anchor(node, side, offset)
    return { id: node.id, side, offset, distance: Math.hypot(x - left, y - top) }
  }).reduce((closest, point) => point.distance < closest.distance ? point : closest)
}

export function edgePath(from, to, edge) {
  const dx = to.x + to.width / 2 - from.x - from.width / 2
  const dy = to.y + to.height / 2 - from.y - from.height / 2
  const defaults = Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? ['right', 'left'] : ['left', 'right']) :
    (dy >= 0 ? ['bottom', 'top'] : ['top', 'bottom'])
  const target = anchor(to, edge.toSide ?? defaults[1], edge.moyuToOffset)
  const source = edge.moyuFromBlock && blockAnchor(from, edge.moyuFromBlock, target, edge.fromSide, edge.moyuFromOffset)
  return connectionPath(source || anchor(from, edge.fromSide ?? defaults[0], edge.moyuFromOffset),
    target, edgeRoute(edge), edgeBend(edge))
}

export function edgeRoute(edge) {
  return ['straight', 'curve', 'elbow'].includes(edge.moyuRoute) ? edge.moyuRoute : 'auto'
}

function polyline(points) {
  const vertices = points.filter(([x, y], index) => !index || x !== points[index - 1][0] || y !== points[index - 1][1])
  const segments = vertices.slice(1).map(([x, y], index) => Math.hypot(x - vertices[index][0], y - vertices[index][1]))
  let remaining = segments.reduce((sum, distance) => sum + distance, 0) / 2
  let [x, y] = vertices[0]
  for (let index = 0; index < segments.length; index++) {
    const length = segments[index]
    if (remaining <= length) {
      const [a, b] = vertices[index]
      const [c, d] = vertices[index + 1]
      x = a + (c - a) * remaining / length
      y = b + (d - b) * remaining / length
      break
    }
    remaining -= length
  }
  const [start, after = start] = vertices
  const end = vertices.at(-1)
  const before = vertices.at(-2) ?? end
  return {
    d: vertices.map((point, index) => `${index ? 'L' : 'M'} ${point.join(' ')}`).join(' '), x, y,
    start: [...start, start[0] - after[0], start[1] - after[1]],
    end: [...end, end[0] - before[0], end[1] - before[1]],
  }
}

export function arrowHead([x, y, dx, dy], size) {
  const distance = Math.hypot(dx, dy)
  if (!distance) return undefined
  const ux = dx / distance
  const uy = dy / distance
  const tip = [x - ux, y - uy]
  const width = size * .4
  const base = [tip[0] - size * ux, tip[1] - size * uy]
  const inside = [tip[0] - size * .72 * ux, tip[1] - size * .72 * uy]
  return `M ${tip.join(' ')} L ${base[0] - uy * width} ${base[1] + ux * width} L ${inside.join(' ')} L ${base[0] + uy * width} ${base[1] - ux * width} Z`
}

function elbowPath([x, y, ax, ay], [u, v, bx, by], bend) {
  const stub = Math.min(42, Math.max(14, Math.hypot(u - x, v - y) / 6))
  const start = [x + ax * stub, y + ay * stub]
  const end = [u + bx * stub, v + by * stub]
  let turns
  if (Boolean(ax) !== Boolean(bx)) {
    const [cx, cy] = ax ? [end[0] + bend.x, start[1] + bend.y] : [start[0] + bend.x, end[1] + bend.y]
    turns = ax ? [[cx, start[1]], [cx, cy], [end[0], cy]] :
      [[start[0], cy], [cx, cy], [cx, end[1]]]
  } else {
    // Work in the direction of the end stubs, then swap axes for vertical routing.
    const swap = ([a, b]) => ax ? [a, b] : [b, a]
    const [p, q] = swap(start)
    const [r, s] = swap(end)
    const [forward, across] = swap([bend.x, bend.y])
    const sign = ax || ay
    const opposing = (bx || by) !== sign
    const facing = opposing && (r - p) * sign >= 0
    const pivot = (facing ? (p + r) / 2 : sign > 0 ? Math.max(p, r) + stub : Math.min(p, r) - stub) + forward
    const nearlyAligned = Math.abs(q - s) < Math.min(12, stub / 2)
    if (nearlyAligned || across || (opposing && !facing)) {
      const lane = (q + s) / 2 + (nearlyAligned || (opposing && !facing) ? -stub : 0) + across
      const first = facing ? (p + pivot) / 2 : opposing ? p : p + sign * stub / 2
      const last = facing ? (r + pivot) / 2 : opposing ? r : pivot
      turns = [[first, q], [first, lane], [last, lane], [last, s]].map(swap)
    } else {
      turns = [[pivot, q], [pivot, s]].map(swap)
    }
  }
  return polyline([[x, y], start, ...turns, end, [u, v]])
}

export function connectionPath(source, target, route, bend = { x: 0, y: 0 }) {
  const [x, y, ax, ay] = source
  const [u, v, bx, by] = target
  if (route === 'straight' || (!bend.x&&!bend.y&&ax===-bx&&ay===-by&&
    ((ax&&y===v&&(u-x)*ax>0)||(ay&&x===u&&(v-y)*ay>0)))) return polyline([[x, y], [u, v]])
  if (route === 'elbow') return elbowPath(source, target, bend)
  if (route === 'curve' && (bend.x || bend.y) && ax === -bx && ay === -by) {
    const turn = Math.min(34, Math.hypot(u - x, v - y) * .13)
    const alignment = Math.max(0, 1 - Math.abs(ax ? v - y : u - x) / 36)
    const bow = turn * alignment
    return connectionCurve(source, target, { x: bend.x + Math.abs(ay) * bow, y: bend.y - Math.abs(ax) * bow })
  }
  return connectionCurve(source, target, bend)
}

export function edgeBend(edge) {
  const { x, y } = edge.moyuBend || {}
  return { x: Number.isSafeInteger(x) ? x : 0, y: Number.isSafeInteger(y) ? y : 0 }
}

export function connectionCurve([x, y, ax, ay], [u, v, bx = 0, by = 0], bend = { x: 0, y: 0 }) {
  const forward=(u-x)*ax+(v-y)*ay
  const t = !bend.x&&!bend.y&&ax===-bx&&ay===-by&&forward>0
    ? Math.min(150,forward*.48)
    : Math.max(30, Math.min(150, Math.hypot(u - x, v - y) / 2))
  const a = [x + ax * t, y + ay * t]
  const b = [u + bx * t, v + by * t]
  const middleX = (x + u) / 2 + 0.375 * (ax + bx) * t + bend.x
  const middleY = (y + v) / 2 + 0.375 * (ay + by) * t + bend.y
  const start = [x, y, x - a[0], y - a[1]]
  const endControl = bx || by ? b : a
  const end = [u, v, u - endControl[0], v - endControl[1]]
  if (!bend.x && !bend.y) return {
    d: `M ${x} ${y} C ${a.join(' ')}, ${b.join(' ')}, ${u} ${v}`,
    x: middleX,
    y: middleY,
    start,
    end,
  }
  // Split the original curve at its midpoint, then move the join and its
  // adjacent control points together. The arrow angles at the anchors stay fixed.
  const first = [(x + a[0]) / 2, (y + a[1]) / 2]
  const beforeMiddle = [(x + 2 * a[0] + b[0]) / 4 + bend.x, (y + 2 * a[1] + b[1]) / 4 + bend.y]
  const afterMiddle = [(u + a[0] + 2 * b[0]) / 4 + bend.x, (v + a[1] + 2 * b[1]) / 4 + bend.y]
  const last = [(u + b[0]) / 2, (v + b[1]) / 2]
  return {
    d: `M ${x} ${y} C ${first.join(' ')}, ${beforeMiddle.join(' ')}, ${middleX} ${middleY} C ${afterMiddle.join(' ')}, ${last.join(' ')}, ${u} ${v}`,
    x: middleX,
    y: middleY,
    start,
    end,
  }
}
