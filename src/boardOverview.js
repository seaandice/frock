import {t,language} from './i18n.js'
import {cardBlocks, markdownLinks, pdfLinks} from './canvas.js'
import {cardText, manualTaskTitle, summaryLines} from './cardTitles.js'

const cached = {'zh-CN':new WeakMap(),en:new WeakMap()}
const clean = value => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : ''
const filename = path => clean(path).split(/[\\/]/).pop()

function siteName(url) {
  try { return new URL(url).hostname.replace(/^www\./, '') }
  catch { return '' }
}

// Cards are immutable. A zoom or pan must never parse all the Markdown again.
export function cardOverview(node) {
  const summaries = cached[language()]
  if (summaries.has(node)) return summaries.get(node)
  let title = clean(node.moyuTitle)
  let lines
  let kind = t("笔记", "Note")
  if (node.type === 'file') {
    const name = filename(node.file)
    title ||= name
    const folder = node.file.split(/[\\/]/).slice(0,-1).join('/')
    lines = title === name ? [folder] : [node.file]
    kind = t("文件", "File")
  } else if (node.type === 'link') {
    const site = siteName(node.url)
    title ||= site || node.url
    lines = [title === site ? node.url.replace(/^[^:]+:\/\/[^/]+\/?/, '') : node.url]
    kind = t("链接", "Link")
  } else {
    const links = [...markdownLinks(node), ...pdfLinks(node)]
    const blocks = cardBlocks(node)
    const body = cardText(node).slice(0, 1024).replace(/data:image\/[^,\s]+,[^\s)]+/gi, '')
    lines = summaryLines(body)
    for (const block of blocks) {
      if (lines.length >= 8) break
      if (typeof block.text === 'string') lines.push(...summaryLines(block.text.slice(0, 256)))
    }
    lines.push(...links.slice(0, 8).map(link => filename(link.path)))
    if (typeof node.moyuWebUrl === 'string') lines.push(siteName(node.moyuWebUrl))
    title ||= manualTaskTitle(node) || lines[0]
    if (node.moyuTask) kind = node.moyuTask.completedAt ? t("已完成", "Done") : t("待完成", "To do")
    else if (links.length) kind = t("文档", "Document")
    else if (blocks.length) kind = t("结构卡片", "Structure card")
  }
  title = clean(title) || t("空白卡片", "Empty card")
  const text = lines.map(clean).filter(line => line && line !== title).join(' · ').slice(0, 320)
  const result = {title, text, kind}
  summaries.set(node, result)
  return result
}

// All thresholds are in screen pixels. Leave room for both borders and complete
// lines. A small card and a large one on the same board can use different tiers.
export function overviewLayout(width, height, scale, title, task=false) {
  const w = width * scale, h = height * scale
  if (w < 27 || h < 16) return {tier:'mark', titleLines:0, bodyLines:0}
  if (w < 57 || h < 28) return {tier:'small', titleLines:1, bodyLines:0}
  if (w < 110 || h < 56) return {tier:'title', titleLines:h >= 37 ? 2 : 1, bodyLines:0}
  // A short heading frees a full extra line of description.
  const short = title && title.length * 13 <= w - (task ? 40 : 23)
  const titleLines = h >= 68 && !short ? 2 : 1
  const bodyLines = Math.min(3, Math.floor((h - 16 - titleLines * 16) / 14))
  return {tier:'detail', titleLines, bodyLines}
}

// Fitting an unusually large card can leave the user stuck in overview. When
// opening one explicitly, show its beginning and keep the editor reachable.
export function readingView(fitted, node, width, height, left=0, top=0) {
  if (node.type === 'group' || fitted.k >= .9) return fitted
  const k = .9
  const x = Math.max(left + 18, (width + left - node.width*k)/2)
  const y = Math.max(top + 18, (height + top - node.height*k)/2)
  return {k, x:x-node.x*k, y:y-node.y*k}
}

// Tiny cards only have room for a few characters. Avoid replacing most of
// those characters with an ellipsis, and never split a combined emoji.
const graphemes = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter() : null
export function smallTitle(title, width) {
  let label = '', remaining = width - 4
  const chars = graphemes ? graphemes.segment(title) : title
  for (const item of chars) {
    const ch = item.segment ?? item
    remaining -= /^[ilI .,]$/.test(ch) ? 3 : /^[a-z0-9]$/.test(ch) ? 6 :
      /^[A-Z]$/.test(ch) ? 7.6 : ch.length > 1 ? 12 : 10
    if (remaining < 0) break
    label += ch
    if (label.length >= 80) break
  }
  return label.trim() || title
}

// Maintain a fine visible stroke even on a Retina screen at 3–15%.
export function overviewWire(k) {
  const wireWidth = Math.max(.6, .76/k, Math.min(3, 1.6/k))
  const arrowSize = Math.max(5, Math.min(28, 3.8/k), Math.min(15, 9.5/k))
  return {wireWidth, arrowSize}
}
