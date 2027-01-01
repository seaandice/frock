import {t as loc} from './i18n.js'
import { closeHistory } from '@milkdown/kit/prose/history'
import { Fragment } from '@milkdown/kit/prose/model'
import { TextSelection } from '@milkdown/kit/prose/state'
import { showPicture } from './showPicture.js'

// Only the view sees the preview URL. The CommonMark node and clipboard
// serializer always use the source from the Markdown file.
export function documentImageView(node, images) {
  const { src, alt, title } = node.attrs
  const dom = document.createElement('img')
  dom.className = 'note-picture'
  dom.decoding = 'async'
  dom.referrerPolicy = 'no-referrer'
  if (/^(https?:\/\/|data:image\/)/i.test(src)) {
    dom.alt = alt
    if (title) dom.title = title
    dom.src = src
    return { dom }
  }
  if (!images || !src) {
    dom.alt = alt || loc('图片无法显示','Cannot display image')
    dom.dataset.state = 'error'
    return { dom }
  }
  return { dom, destroy: showPicture(dom, images, src, alt, title) }
}

export function documentImageTarget(view, point, isCurrent) {
  const { doc, selection, schema } = view.state
  const image = schema.nodes.image
  if (!view.editable || view.composing || !image) return null

  let $pos = selection.$to
  if (point) {
    const target = view.dom.ownerDocument.elementFromPoint(point.x, point.y)
    if (target?.closest('.milkdown-code-block, .cell-preview, .inline-canvas-host, .markdown-embedded-document-wrap, .markdown-web-preview, .markdown-diagram')) return null
    const hit = view.posAtCoords({ left: point.x, top: point.y })
    if (!hit) return null
    $pos = doc.resolve(hit.pos)
    // A drop between blocks can land at document depth rather than in text.
    if (!$pos.parent.inlineContent) $pos = TextSelection.between($pos, $pos).$head
  } else if (selection.node?.isBlock) return null
  const { parent, pos } = $pos
  if (!parent.inlineContent || parent.type.spec.code ||
      !parent.canReplaceWith($pos.index(), $pos.index(), image)) return null

  return items => {
    // The picker can stay open while another document replaces this view.
    if (!isCurrent() || view.isDestroyed || !view.dom.isConnected || !view.editable ||
        view.composing || view.state.doc !== doc) return false
    if (!Array.isArray(items) || !items.length || items.some(item =>
      typeof item?.src !== 'string' || !item.src.trim() ||
      /^\s*(?:[a-z][\w+.-]*:|[\\/])|[\r\n]/i.test(item.src))) return false
    const content = Fragment.fromArray(items.map(({ src, alt }) =>
      image.create({ src, alt: typeof alt === 'string' ? alt : '' })))
    const tr = closeHistory(view.state.tr).insert(pos, content)
    tr.setSelection(TextSelection.create(tr.doc, pos + content.size))
    view.dispatch(tr.scrollIntoView())
    // Keep text typed immediately after the batch in a separate undo step.
    view.dispatch(closeHistory(view.state.tr))
    view.focus()
    return true
  }
}
