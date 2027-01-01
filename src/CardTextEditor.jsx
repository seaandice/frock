import {t} from './i18n.js'
import {highlights} from './highlight'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Editor, defaultValueCtx, editorViewCtx, editorViewOptionsCtx, rootAttrsCtx, rootCtx, serializerCtx } from '@milkdown/kit/core'
import { history } from '@milkdown/kit/plugin/history'
import { commonmark, createCodeBlockInputRule } from '@milkdown/kit/preset/commonmark'
import { gfm } from '@milkdown/kit/preset/gfm'
import { Plugin, Selection, TextSelection } from '@milkdown/kit/prose/state'
import { $inputRule, $prose, replaceAll } from '@milkdown/kit/utils'
import { cardMath, configureCardMath, startCardFormula } from './cardMath'
import './cardMath.css'
import { richFenceRule } from './richFence'
import { webUrl } from './webLinks'
import '@milkdown/kit/prose/view/style/prosemirror.css'

// The default rule changes the entire paragraph, including existing card text.
const cardMarkdown = commonmark.map(plugin =>
  plugin === createCodeBlockInputRule ? $inputRule(richFenceRule) : plugin)

function insertLink(view, event) {
  const { state } = view
  const { from, to, empty, $from } = state.selection
  const shortcut = (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'k'
  const slash = event.key === 'Enter' && !event.ctrlKey && !event.metaKey && empty &&
    $from.parent.type.name === 'paragraph' && /^\s*\/(网页|link)\s*$/i.test($from.parent.textContent)
  if (!shortcut && !slash) return false
  const selection = slash ? '' : state.doc.textBetween(from, to, ' ')
  const entered = window.prompt(t("请输入网页地址", "Enter a web address"), webUrl(selection.trim()) ?? 'https://')
  const href = entered && webUrl(entered.trim())
  if (href) {
    const start = slash ? $from.start() : from
    const end = slash ? $from.end() : to
    const label = selection.trim() || href
    const mark = state.schema.marks.link.create({ href })
    view.dispatch(state.tr.replaceWith(start, end, state.schema.text(label, [mark])).scrollIntoView())
    view.focus()
  }
  return true
}

export default function CardTextEditor({ text, editable, autoFocus, onFocus, onDraft, onCommit, openLink }) {
  const host = useRef(null)
  const session = useRef(null)
  const pendingClick = useRef(autoFocus ? { atEnd: true } : null)
  const options = useRef({ text, editable, onDraft, openLink })
  const [failed, setFailed] = useState(false)

  useLayoutEffect(() => {
    options.current = { text, editable, onDraft, openLink }
    const current = session.current
    if (!current) return
    if (current.editable !== editable) {
      current.editable = editable
      current.view.setProps({ editable: () => options.current.editable })
    }
    if (current.text === text) return
    current.text = text
    if (current.value !== text) {
      current.resetting = true
      try {
        current.editor.action(replaceAll(text, true))
      } finally {
        current.resetting = false
      }
    }
    current.value = text
    current.baseline = current.editor.action(ctx => ctx.get(serializerCtx)(current.view.state.doc))
  }, [text, editable, onDraft, openLink])

  useEffect(() => {
    const initial = options.current
    const mount = document.createElement('div')
    mount.className = 'card-editor-host'
    host.current.append(mount)
    let disposed = false
    const editor = Editor.make().config(configureCardMath).config(ctx => {
      ctx.set(rootCtx, mount)
      ctx.set(rootAttrsCtx, { class: 'card-editor-mount' })
      ctx.set(defaultValueCtx, initial.text)
      ctx.set(editorViewOptionsCtx, {
        editable: () => options.current.editable,
        attributes: { class: 'markdown', 'aria-label': t("卡片文字", "Card text"), 'aria-multiline': 'true', spellcheck: 'false' },
        handleClick(view, _position, event) {
          const lastBlock = view.dom.lastElementChild
          if (options.current.editable && !event.shiftKey && event.target === view.dom && lastBlock &&
            event.clientY >= lastBlock.getBoundingClientRect().bottom) {
            view.dispatch(view.state.tr.setSelection(Selection.atEnd(view.state.doc)))
            view.focus()
            return true
          }
          const anchor = event.target.closest('a[href]')
          if (!anchor) return false
          if (options.current.editable && !event.ctrlKey && !event.metaKey) {
            event.preventDefault()
            return false
          }
          const href = webUrl(anchor.getAttribute('href'))
          if (href) options.current.openLink(href)
          return true
        },
        handleKeyDown(view, event) {
          if (event.isComposing) return false
          if (startCardFormula(view, event)) return true
          if (event.key === 'Escape' || (event.key === 'Enter' && (event.ctrlKey || event.metaKey))) {
            event.stopPropagation()
            view.dom.blur()
            return true
          }
          return insertLink(view, event)
        },
      })
    }).use(cardMarkdown).use(gfm).use(cardMath).use(history).use(highlights).use($prose(ctx => new Plugin({
      view: () => ({
        update(view, previous) {
          const current = session.current
          if (disposed || !current || current.resetting || view.state.doc.eq(previous.doc)) return
          const markdown = ctx.get(serializerCtx)(view.state.doc)
          current.value = markdown === current.baseline ? current.text : markdown
          options.current.onDraft(current.value)
        },
      }),
    })))
    const ready = editor.create()
    ready.then(() => {
      if (disposed) return
      const view = editor.action(ctx => ctx.get(editorViewCtx))
      const latest = options.current
      if (latest.text !== initial.text) editor.action(replaceAll(latest.text, true))
      session.current = {
        editor, view, text: latest.text, value: latest.text, editable: latest.editable,
        baseline: editor.action(ctx => ctx.get(serializerCtx)(view.state.doc)),
      }
      view.setProps({ editable: () => options.current.editable })
      const point = pendingClick.current
      pendingClick.current = null
      if (point && latest.editable) {
        const position = point.atEnd ? null : view.posAtCoords(point)?.pos
        const selection = position == null ? Selection.atEnd(view.state.doc) : TextSelection.near(view.state.doc.resolve(position))
        view.dispatch(view.state.tr.setSelection(selection))
        view.focus()
      }
    }).catch(() => {
      if (!disposed) {
        mount.remove()
        setFailed(true)
      }
    })
    return () => {
      disposed = true
      session.current = null
      mount.remove()
      void ready.then(() => editor.destroy()).catch(() => {})
    }
  }, [])

  if (failed) return <textarea autoFocus={autoFocus && editable} aria-label={t("卡片文字", "Card text")} className="card-text-fallback" defaultValue={text} readOnly={!editable}
    onFocus={onFocus} onBlur={event => onCommit(event.currentTarget.value)} onChange={event => onDraft(event.currentTarget.value)} />

  return <div className="card-text-editor" ref={host}
    onPointerDown={event => {
      if (editable && event.button === 0 && !session.current) {
        pendingClick.current = { left: event.clientX, top: event.clientY }
      }
    }}
    onFocus={onFocus}
    onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget) && session.current) onCommit(session.current.value)
    }} />
}
