import { toString } from 'mdast-util-to-string'
import remarkParse from 'remark-parse'
import { unified } from 'unified'

const markdown = unified().use(remarkParse)
const headings = new WeakMap()

export function positionedText(node) {
  return Array.isArray(node.moyuPositionedText) ? node.moyuPositionedText.filter(note =>
    typeof note?.id === 'string' && typeof note.text === 'string' &&
    [note.x, note.y, note.width, note.height].every(Number.isSafeInteger)) : []
}

export function cardText(node) {
  return [node.text, ...positionedText(node).map(note => note.text)]
    .filter(text => text.trim()).join('\n\n')
}

function firstHeading(text) {
  for (const block of markdown.parse(text).children) {
    if (block.type !== 'heading' || block.depth !== 1) continue
    const title = toString(block, { includeHtml: false }).replace(/\s+/g, ' ').trim()
    if (title) return title
  }
  return ''
}

export function markdownHeading(node) {
  if (!headings.has(node)) {
    let heading = firstHeading(node.text)
    for (const note of positionedText(node)) {
      if (heading) break
      heading = firstHeading(note.text)
    }
    headings.set(node, heading)
  }
  return headings.get(node)
}

export function manualTaskTitle(node) {
  const title = node.moyuTask?.title
  return typeof title === 'string' ? title.trim() : ''
}

export function textCardTitle(node, fallback) {
  if (typeof node.moyuTitle === 'string') return node.moyuTitle.trim() || fallback
  const heading = markdownHeading(node) || manualTaskTitle(node)
  if (heading) return heading
  const text = node.text.trim() || positionedText(node).find(note => note.text.trim())?.text.trim() || ''
  return text.split('\n')[0].replace(/^#{1,6}\s+/, '') || fallback
}

// Read only visible characters, preserving line boundaries between list items.
// Plain notes don't need the Markdown parser on the first overview frame.
export function summaryLines(text) {
  const plain = value => value.split(/\r?\n/).map(line =>
    line.replace(/^\s*(?:[•·]\s*|\[[ xX]\]\s+)/, '').replace(/\s+/g, ' ').trim()).filter(Boolean)
  if (!/[#`*_[\]<>!~\\]|^\s*(?:[-+]|\d+[.)])\s/m.test(text)) return plain(text)
  function lines(block) {
    if (['root', 'list', 'listItem', 'blockquote'].includes(block.type)) return block.children.flatMap(lines)
    if (['definition', 'html', 'thematicBreak'].includes(block.type)) return []
    return plain(toString(block, {includeHtml:false}))
  }
  return lines(markdown.parse(text))
}
