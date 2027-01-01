import {t} from './i18n.js'
import { arrowHead, colorOf, parseCanvas } from './canvas'
import { layoutEdges } from './edgeLayout'
import {logicRoutes} from './logicRoutes'
import {logicMode} from './logicModel'
import {nodeName,roleOf} from './logicEdits'
import { textCardTitle } from './cardTitles'

const svgNamespace = 'http://www.w3.org/2000/svg'

function shape(tag, attrs, text) {
  const item = document.createElementNS(svgNamespace, tag)
  for (const [key, value] of Object.entries(attrs)) item.setAttribute(key, value)
  if (text) item.textContent = text
  return item
}

export function embeddedCanvas(path, load, open, { openLabel = t("打开白板", "Open board") } = {}) {
  const figure = document.createElement('figure')
  figure.className = 'markdown-embedded-canvas'
  figure.contentEditable = 'false'
  const caption = document.createElement('figcaption')
  caption.textContent = path.split('/').at(-1)
  const button = document.createElement('button')
  button.type = 'button'
  button.textContent = openLabel
  button.addEventListener('click', () => open(path))
  caption.append(button)
  const status = document.createElement('p')
  status.textContent = t("正在读取白板…", "Loading board…")
  figure.append(caption, status)
  figure.addEventListener('dblclick', () => open(path))
  void load(path).then(({ raw }) => {
    const doc=parseCanvas(raw)
    const { nodes, edges, moyuDiagram } = doc
    const logic=moyuDiagram==='logic'
    const mode=logicMode(doc)
    const title=logic?(mode==='free'?t("自由画布", "Freeform"):t("电路图", "Circuit")):t("白板", "Board")
    if(logic)button.textContent=t('在左侧编辑'+title,'Edit '+title+' on the left')
    if (!nodes.length) {
      status.textContent = t("空白", "Empty ")+title
      return
    }
    const svg = shape('svg', { 'aria-label': caption.firstChild.textContent, role: 'img' })
    const routes = logic?logicRoutes(nodes,edges,mode):layoutEdges(nodes, edges)
    function card(node) {
      if(logic) {
        const {x,y,width,height}=node
        const stroke=colorOf(node.color)||'var(--accent-ink)'
        const kind=roleOf(node)
        const style={fill:'color-mix(in srgb,'+stroke+' 12%,var(--surface))',stroke,'stroke-width':1.5}
        const cx=x+width/2,cy=y+height/2
        svg.append(kind==='decision'?shape('polygon',{...style,points:[x,cy,cx,y,x+width,cy,cx,y+height].join(' ')}):
          shape('rect',{...style,x,y,width,height,rx:kind==='input'||kind==='topic'?height/2:14}))
        const chars=Array.from(nodeName(node)),limit=Math.max(2,Math.floor(width/(kind==='decision'?19:14)))
        const text=shape('text',{x:x+width/2,y:y+height/2,'text-anchor':'middle','dominant-baseline':'central',
          'font-size':14,'font-weight':600,fill:'var(--ink)'},chars.length>limit?chars.slice(0,limit-1).join('')+'…':nodeName(node))
        text.append(shape('title',{},nodeName(node)))
        svg.append(text)
        return
      }
      svg.append(shape('rect', { x: node.x, y: node.y, width: node.width, height: node.height,
        rx: 8, fill: node.type === 'group' ? 'none' : 'var(--surface)', stroke: colorOf(node.color) || 'var(--accent-ink)' }))
      const label = node.type === 'text' ? textCardTitle(node) || node.text.split('\n')[0] :
        node.label || node.file || node.url || ''
      const max = Math.max(0, Math.floor((node.width - 20) / 12))
      if (max > 1 && node.height >= 26) svg.append(shape('text', {
        x: node.x + 10, y: node.y + 22, fill: 'currentColor', 'font-size': 14,
      }, [...label].length > max ? [...label].slice(0, max - 1).join('') + '…' : label))
    }
    nodes.filter(node => node.type === 'group').forEach(card)
    const circuit=logic&&mode==='circuit'
    const lines = shape('g', { 'stroke-linecap':circuit?'butt':'round', 'stroke-linejoin':circuit?'miter':'round' })
    const labels = shape('g', { 'font-size':12, 'text-anchor':'middle', 'dominant-baseline':'central',
      fill:'var(--muted)', stroke:'var(--canvas)', 'stroke-width':6, 'paint-order':'stroke', 'stroke-linejoin':'round' })
    for (const edge of edges) {
      const geometry = routes.get(edge.id)
      if (!geometry) continue
      const color = colorOf(edge.color) || 'var(--edge-tone, #64748b)'
      lines.append(shape('path', { d:geometry.d, stroke:'var(--canvas)', 'stroke-width':5.2, fill:'none' }))
      const stroke = shape('path', { d:geometry.d, stroke:color, 'stroke-width':1.6, fill:'none',
        'stroke-dasharray':edge.moyuDashed?'6 4':'none' })
      if (edge.label) stroke.append(shape('title', {}, edge.label))
      lines.append(stroke)
      if (edge.toEnd !== 'none') lines.append(shape('path', { d: arrowHead(geometry.end, Math.min(9,geometry.arrowLimit??9))||'', fill: color }))
      if (edge.fromEnd === 'arrow') lines.append(shape('path', { d: arrowHead(geometry.start, 9)||'', fill: color }))
      if (geometry.label) {
        const { x,y,text } = geometry.label
        const label = shape('text', { x,y }, text)
        label.append(shape('title', {}, edge.label))
        labels.append(label)
      }
    }
    svg.append(lines,labels)
    nodes.filter(node => node.type !== 'group').forEach(card)
    let x = Math.min(...nodes.map(node => node.x)) - 18
    let y = Math.min(...nodes.map(node => node.y)) - 18
    let width = Math.max(...nodes.map(node => node.x + node.width)) + 18 - x
    let height = Math.max(...nodes.map(node => node.y + node.height)) + 18 - y
    const update = () => svg.setAttribute('viewBox', [x, y, width, height].join(' '))
    function zoom(factor) {
      if (width * factor < 40 || width * factor > 100000) return
      x += width * (1 - factor) / 2
      y += height * (1 - factor) / 2
      width *= factor
      height *= factor
      update()
    }
    for (const [label, factor] of [[t("缩小", "Zoom out"), 1.25], [t("放大", "Zoom in"), 0.8]]) {
      const control = document.createElement('button')
      control.type = 'button'
      control.textContent = label
      control.addEventListener('click', () => zoom(factor))
      caption.insertBefore(control, button)
    }
    let pointer
    svg.addEventListener('pointerdown', event => {
      if (event.button !== 0) return
      pointer = { id: event.pointerId, x: event.clientX, y: event.clientY }
      svg.setPointerCapture(event.pointerId)
    })
    svg.addEventListener('pointermove', event => {
      if (pointer?.id !== event.pointerId) return
      const scale = Math.min(svg.clientWidth / width, svg.clientHeight / height)
      if (!scale) return
      x -= (event.clientX - pointer.x) / scale
      y -= (event.clientY - pointer.y) / scale
      pointer = { id: event.pointerId, x: event.clientX, y: event.clientY }
      update()
    })
    svg.addEventListener('lostpointercapture', () => { pointer = null })
    status.replaceWith(svg)
    // An external detour or a connection label may lie beyond the outermost card.
    if (edges.length && svg.getClientRects().length) {
      const bounds = svg.getBBox()
      const left = Math.min(x,bounds.x-18), top = Math.min(y,bounds.y-18)
      width = Math.max(x+width,bounds.x+bounds.width+18)-left
      height = Math.max(y+height,bounds.y+bounds.height+18)-top
      x=left
      y=top
    }
    update()
  }).catch(() => {
    status.textContent = t("无法读取白板，请检查文件路径。", "Cannot read the board. Check the file path.")
  })
  return figure
}
