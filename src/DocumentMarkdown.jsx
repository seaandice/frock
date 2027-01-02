import {t as loc,useLanguage} from './i18n.js'
import {bindings,hint,useShortcuts} from './shortcuts'
import {HeadingIndex} from './HeadingIndex'
import {createTable} from '@milkdown/kit/preset/gfm'
import {tableMarkerId} from './tableRemoval.js'
import {cellWidgets,bindCellMenu} from './cellWidgets'
import {CellDialog} from './CellDocument'
import {markdownViewport} from './markdownViewport'
import { documentImageTarget, documentImageView } from './documentImages'
import {remarkRichFormulas} from './remarkFormulas'
import {pasteFormula} from './mathPaste'
import {trackSurface, remember, recall} from './readingPosition'
import {highlights} from './highlight'
import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { EditorView as CodeEditorView } from '@codemirror/view'
import { Crepe } from '@milkdown/crepe'
import { commandsCtx, editorViewCtx, serializerCtx } from '@milkdown/kit/core'
import { toggleLinkCommand, linkTooltipConfig } from '@milkdown/kit/component/link-tooltip'
import { defaults, fromEvent, keyEventOptions } from './shortcutKeys'
import { uploadConfig } from '@milkdown/kit/plugin/upload'
import {toggleMark,selectAll} from '@milkdown/kit/prose/commands'
import {closeHistory,redo,undo} from '@milkdown/kit/prose/history'
import { NodeSelection, Plugin, PluginKey, TextSelection } from '@milkdown/kit/prose/state'
import { Decoration, DecorationSet } from '@milkdown/kit/prose/view'
import { $inputRule, $prose, $remark } from '@milkdown/kit/utils'
import { createCodeBlockInputRule } from '@milkdown/kit/preset/commonmark'
import { richFenceRule } from './richFence'
import { webUrl } from './webLinks'
import Icon from './Icons'
import InlineCanvas from './InlineCanvas'
import MermaidDiagram from './MermaidDiagram'
import {isMermaid} from './mermaidSource'
import CodeFoldButton from './CodeFoldButton'
import {codeFoldKey,isCodeFolded,setCodeFolded} from './codeFolds'
import {replaceSelectedCode} from './regionSelect'
import WebPreview from './WebPreview'
import DocumentEmbed from './DocumentEmbed'
import '@milkdown/crepe/theme/common/style.css'
import '@milkdown/crepe/theme/frame.css'
import './documentImages.css'
import './richCodeFolds.css'

const richMath=$remark('frockFormulaParser',()=>remarkRichFormulas)
const { Feature } = Crepe
const toolbarCommands = { bold: 'bold', italic: 'italic', strikethrough: 'richStrike', code: 'code', link: 'link' }

function ariaShortcut(id) {
  const combo = bindings()[id]
  if (!combo) return ''
  const { metaKey, ctrlKey, altKey, shiftKey, key } = keyEventOptions(combo)
  const name = key === ' ' ? 'Space' : key.length === 1 ? key.toUpperCase() : key
  return [metaKey && 'Meta', ctrlKey && 'Control', altKey && 'Alt', shiftKey && 'Shift', name].filter(Boolean).join('+')
}

const toolbarLabels = {
  bold: ['加粗','Bold'], italic: ['斜体','Italic'], strikethrough: ['删除线','Strikethrough'],
  code: ['行内代码','Inline code'], link: ['添加或移除链接','Add or remove link'], latex: ['行内公式','Inline math'],
}

// Crepe rebuilds the slash menu when users search. Localize its labels before filtering.
function buildMenu(builder) {
  const groups = { text: loc('文本','Text'), list: loc('列表','Lists'), advanced: loc('插入','Insert') }
  const labels = {
    text: loc('正文','Paragraph'), h1: loc('一级标题','Heading 1'), h2: loc('二级标题','Heading 2'),
    h3: loc('三级标题','Heading 3'), h4: loc('四级标题','Heading 4'), h5: loc('五级标题','Heading 5'),
    h6: loc('六级标题','Heading 6'), quote: loc('引用','Quote'), divider: loc('分隔线','Divider'),
    'bullet-list': loc('无序列表','Bulleted list'), 'ordered-list': loc('有序列表','Numbered list'),
    'task-list': loc('任务列表','Task list'), code: loc('代码块','Code block'), table: loc('表格','Table'), math: loc('公式','Math'),
  }
  for (const group of builder.build()) {
    group.label = groups[group.key] ?? group.label
    for (const item of group.items) item.label = labels[item.key] ?? item.label
  }
}

function refreshLanguage(editor) {
  editor.editor.action(ctx => {
    // Crepe bundles a private copy of the placeholder plugin. Resolve its context by name.
    if (ctx.isInjected('placeholderConfigCtx')) ctx.update('placeholderConfigCtx', config => ({...config, text:loc('开始输入 Markdown','Start typing Markdown')}))
    if (ctx.isInjected(linkTooltipConfig.key)) ctx.update(linkTooltipConfig.key, config => ({...config, inputPlaceholder:loc('粘贴链接','Paste a link')}))
    const view = ctx.get(editorViewCtx)
    view.dispatch(view.state.tr.setMeta('addToHistory',false).setMeta('markdownViewMode',true))
  })
}

// Crepe caches toolbar items. Resolve their hints again on each selection change.
function buildToolbar(builder) {
  for (const group of builder.build()) {
    group.items = group.items.map(item => {
      const id = toolbarCommands[item.key]
      const labels = toolbarLabels[item.key]
      if (!labels) return item
      return {
        ...item,
        get label() { return loc(...labels) },
        get shortcut() { return id ? hint(id) : item.shortcut },
        get ariaKeyshortcuts() { return id ? ariaShortcut(id) : item.ariaKeyshortcuts },
      }
    })
  }
}

const frontMatter = /^---[ \t]*\r?\n[\s\S]*?^(?:---|\.\.\.)[ \t]*(?:\r?\n|$)(?:\r?\n)*/m
const syntax = { strong: '**', emphasis: '*', strike_through: '~~', inlineCode: '`' }

const widgetRoots = new WeakMap()

// Keep the preview mounted while the user edits the preceding code block.
// getPos tracks the widget even when text is inserted earlier in the document.
function diagramWidget(position, index, fileKey, diagrams) {
  return Decoration.widget(position, (view, getPos) => {
    const element = document.createElement('div')
    element.contentEditable = 'false'
    const root = createRoot(element)
    widgetRoots.set(element, root)
    let previous
    const update = () => {
      const end = getPos()
      if (end == null) return
      const source = view.state.doc.resolve(end).nodeBefore?.textContent
      if (source == null || source === previous) return
      previous = source
      root.render(<MermaidDiagram source={source} index={index} fileKey={fileKey}/>)
    }
    diagrams.set(element, update)
    update()
    return element
  }, {
    key: 'mermaid-preview-' + index, side: -1, stopEvent: () => true, ignoreSelection: true,
    destroy(element) { diagrams.delete(element); releaseWidget(element) }
  })
}

function webPreviewWidget(url, desktop, openLink, display) {
  const element = document.createElement('div')
  element.className = 'markdown-web-preview'
  element.contentEditable = 'false'
  const root = createRoot(element)
  widgetRoots.set(element, root)
  root.render(<WebPreview url={url} desktop={desktop} openLink={openLink} display={display} />)
  return element
}

function documentEmbedWidget(path, desktop, openDocument, images) {
  const element = document.createElement('div')
  element.className = 'markdown-embedded-document-wrap'
  element.contentEditable = 'false'
  const root = createRoot(element)
  widgetRoots.set(element, root)
  root.render(<DocumentEmbed images={images} path={path} desktop={desktop} openDocument={openDocument} />)
  return element
}

function releaseWidget(element) {
  const root = widgetRoots.get(element)
  if (root) queueMicrotask(() => root.unmount())
}

// Keep deletion separate from adjacent typing in both directions of history.
function removeBlock(view, start, end) {
  const tr = closeHistory(view.state.tr).delete(start,end)
  const caret = tr.doc.resolve(Math.min(start,tr.doc.content.size))
  tr.setSelection(TextSelection.near(caret,caret.nodeAfter?.attrs.language === 'canvas' ? -1 : 1))
  view.dispatch(tr.scrollIntoView())
  view.dispatch(closeHistory(view.state.tr))
  view.focus()
}

function isTableMarker(node) {
  return node?.type.name === 'paragraph' && node.childCount === 1 &&
    node.firstChild.type.name === 'html' && tableMarkerId(node.firstChild.attrs.value)
}

function tableTools(position, active) {
  const label = loc('删除整张表格','Delete table')
  return Decoration.widget(position, (view, getPos) => {
    const tools = document.createElement('div')
    tools.className = active ? 'md-table-tools is-current' : 'md-table-tools'
    const root = createRoot(tools)
    widgetRoots.set(tools, root)
    function removeTable(event) {
      if (event.detail > 1) return
      if (!tools.isConnected || view.isDestroyed || !view.editable || view.composing) return
      // A different table may have the caret. Follow this widget as the document moves.
      const start = getPos()
      if (start == null) return
      const table = view.state.doc.nodeAt(start)
      if (table?.type.name !== 'table') return
      // Milkdown parses a standalone cell-document marker as an HTML atom
      // in its own paragraph. Never remove comments inside ordinary prose.
      const prev = view.state.doc.resolve(start).nodeBefore
      const marker = isTableMarker(prev)
      removeBlock(view, marker ? start - prev.nodeSize : start, start + table.nodeSize)
    }
    root.render(<button type="button" className="table-remove" title={label} aria-label={label}
      onMouseDown={event => event.preventDefault()} onClick={removeTable}><Icon name="trash" size={16} /></button>)
    return tools
  }, { side: 1, key: `table-tools-${label}-${active}`, stopEvent: () => true, ignoreSelection: true, destroy: releaseWidget })
}

// This lives beside the code node, outside Milkdown's recycled CodeMirror DOM.
// The widget follows its block, including when the preceding text changes.
function codeTools(position, node, folded, fileKey, folds) {
  const language = node.attrs.language || ''
  const lines = folded && node.textContent ? node.textContent.split('\n').length : 0
  return Decoration.widget(position, (view, getPos) => {
    const tools = document.createElement('div')
    tools.className = 'rich-code-tools'
    tools.contentEditable = 'false'
    const root = createRoot(tools)
    widgetRoots.set(tools,root)
    function toggle() {
      if (!tools.isConnected || view.isDestroyed || view.composing) return
      const start = getPos()
      const key = folds.keys.get(start)
      if (!key || folds.doc !== view.state.doc) return
      const block = view.state.doc.nodeAt(start)
      if (block?.type.name !== 'code_block') return
      const end = start + block.nodeSize
      const { from, to } = view.state.selection
      const inside = !folded && from < end && to > start
      // Never leave a focused text field or selection inside hidden code.
      if (!folded && (view.nodeDOM(start)?.contains(document.activeElement) || (inside && view.hasFocus())))
        document.activeElement.blur()
      const { tr, doc } = view.state
      if (inside) {
        for (const direction of [1,-1]) {
          const next = TextSelection.findFrom(doc.resolve(direction === 1 ? end : start),direction,true)
          if (next && next.$head.parent.type.name !== 'code_block') {
            tr.setSelection(next)
            break
          }
        }
      }
      setCodeFolded(fileKey,key,!folded)
      view.dispatch(tr.setMeta('addToHistory',false).setMeta('markdownViewMode',true))
    }
    root.render(<CodeFoldButton language={language} lines={lines} folded={folded} onToggle={toggle}/>)
    return tools
  }, {
    key: `rich-code-${folded}-${lines}-${language}`, side: 1,
    stopEvent: () => true, ignoreSelection: true, destroy: releaseWidget,
  })
}

function editorDecorations(state, { fileKey, folds, editing, diagrams, addCells, focusMode, loadCanvas, openCanvas, openLink, openDocument, desktop, images }) {
  const decorations = []
  // Compute content keys only on document changes, never on cursor motion.
  const seen = folds.doc !== state.doc ? new Map() : null
  if (seen) {
    folds.doc = state.doc
    folds.keys.clear()
  }
  let diagramIndex = 0
  state.doc.descendants((node, position) => {
    if (node.type.name === 'table') {
      const { head } = state.selection
      decorations.push(tableTools(position, head > position && head < position + node.nodeSize))
      return false
    }
    if (node.type.name !== 'code_block') return
    const language = node.attrs.language
    if (language !== 'canvas' && language !== 'doc') {
      if (seen) folds.keys.set(position,codeFoldKey(language,node.textContent,seen))
      // Keyboard navigation or typing a duplicate snippet must not hide an active caret.
      const active = editing && state.selection.head > position && state.selection.head < position + node.nodeSize
      const folded = !active && isCodeFolded(fileKey,folds.keys.get(position))
      decorations.push(codeTools(position,node,folded,fileKey,folds))
      if (folded) decorations.push(Decoration.node(position,position+node.nodeSize,{class:'rich-code-folded'}))
    }
    if (isMermaid(language)) {
      decorations.push(diagramWidget(position + node.nodeSize, diagramIndex++, fileKey, diagrams))
      return false
    }
    const source = node.textContent.trim()
    if (!source) return
    let render
    if (language === 'canvas' && loadCanvas && !/[\r\n]/.test(source)) {
      render = (view,getPos) => {
        const element = document.createElement('div')
        element.contentEditable = 'false'
        element.className = 'inline-canvas-host'
        const root = createRoot(element)
        widgetRoots.set(element,root)
        const removeEmbed = () => {
          if (!element.isConnected || view.isDestroyed || !view.editable || view.composing) return
          // The decoration follows its hidden code block as nearby prose moves.
          const end = getPos()
          if (end == null) return
          const block = view.state.doc.resolve(end).nodeBefore
          if (block?.type.name !== 'code_block' || block.attrs.language !== 'canvas' || block.textContent.trim() !== source) return
          removeBlock(view, end - block.nodeSize, end)
        }
        const exit=(direction,event)=>{
          if (!element.isConnected || view.isDestroyed || !view.editable || view.composing) return false
          const end=getPos()
          if (end==null) return false
          const block=view.state.doc.resolve(end).nodeBefore
          if(block?.type.name!=='code_block'||block.attrs.language!=='canvas')return false
          enterProse(view,event,direction<0?end-block.nodeSize:end,direction<0)
        }
        root.render(<InlineCanvas path={source} load={loadCanvas} open={openCanvas} openDocument={openDocument}
          desktop={desktop} removeEmbed={removeEmbed} onExit={exit} />)
        return element
      }
    } else if (language === 'web' || language === 'video') {
      const url = webUrl(source)
      if (url && !/\s/.test(source)) render = () => webPreviewWidget(url, desktop, openLink, language === 'video' ? 'cover' : 'compact')
    } else if (language === 'doc' && desktop && openDocument && !/[\r\n]/.test(source)) {
      render = () => documentEmbedWidget(source, desktop, openDocument, images)
    }
    if (!render) return
    if (language === 'canvas') decorations.push(Decoration.node(position, position + node.nodeSize, { class: 'markdown-canvas-source' }))
    if (language === 'doc') decorations.push(Decoration.node(position, position + node.nodeSize, { class: 'markdown-doc-source' }))
    decorations.push(Decoration.widget(position + node.nodeSize, render, {
      side: -1, key: `${language}-${source}`, stopEvent: () => true, ignoreSelection: true,
      destroy: releaseWidget,
    }))
  })
  const { $head, empty } = state.selection
  if (focusMode && $head.depth > 0) {
    decorations.push(Decoration.node($head.before(1), $head.after(1), { class: 'markdown-focused-block' }))
  }
  if (empty && $head.parent.isTextblock) {
    const segments = []
    $head.parent.forEach((node, offset) => {
      segments.push({ start: offset, end: offset + node.nodeSize, marks: node.marks })
    })
    const relative = $head.parentOffset
    const current = segments.findIndex(segment => segment.start < relative && relative <= segment.end)
    for (const mark of segments[current]?.marks ?? []) {
      const delimiter = syntax[mark.type.name]
      if (!delimiter) continue
      let left = current
      let right = current
      while (left > 0 && mark.isInSet(segments[left - 1].marks)) left--
      while (right + 1 < segments.length && mark.isInSet(segments[right + 1].marks)) right++
      const start = $head.start() + segments[left].start
      const end = $head.start() + segments[right].end
      if ($head.pos === end && !mark.isInSet(state.storedMarks ?? $head.marks())) continue
      for (const [position, side] of [[start, -1], [end, 1]]) {
        decorations.push(Decoration.widget(position, () => {
          const marker = document.createElement('span')
          marker.className = 'markdown-syntax-marker'
          marker.setAttribute('aria-hidden', 'true')
          marker.textContent = delimiter
          return marker
        }, { key: `${mark.type.name}-${position}-${side}`, side, ignoreSelection: true }))
      }
    }
  }
  addCells(state,decorations)
  return DecorationSet.create(state.doc, decorations)
}

function documentSummary(doc) {
  const headings = []
  doc.descendants((node, position) => {
    if (node.type.name === 'heading' && node.textContent.trim()) {
      headings.push({ key:'h'+headings.length, position, level: node.attrs.level, label: node.textContent })
    }
  })
  const content = doc.textBetween(0, doc.content.size, '\n')
  const words = content.match(/\p{Script=Han}|(?:(?!\p{Script=Han})[\p{L}\p{N}])+/gu)?.length ?? 0
  return { headings, words }
}

function standaloneMedia(node) {
  return node?.type.name === 'paragraph' && node.childCount === 1 &&
    ['image','math_inline'].includes(node.firstChild.type.name)
}

function isStandaloneBlock(node) {
  return node && (!node.isTextblock || node.type.name === 'code_block' || standaloneMedia(node))
}

// A paragraph before the first table or between two widgets is only a
// landing place until the user types. Do not serialize it as a stray <br />.
// Track the paragraph start across edits so Undo also restores a clean note.
const landingLines = new PluginKey('frockLandingLines')
function mapLandingLines(tr,positions) {
  if (!tr.docChanged) return positions
  const next = []
  for (const pos of positions) {
    const mapped = tr.mapping.mapResult(pos,1)
    if (!mapped.deleted && tr.doc.nodeAt(mapped.pos)?.type.name === 'paragraph') next.push(mapped.pos)
  }
  const added = tr.getMeta(landingLines)
  if (added != null) next.push(added)
  return next
}
function withoutLandingLines(state) {
  const { doc } = state
  const positions = landingLines.getState(state)
  if (!positions.length) return doc
  const content = []
  doc.forEach((node,pos) => {
    if (node.content.size || !positions.includes(pos)) content.push(node)
  })
  return content.length && content.length !== doc.childCount ? doc.type.create(doc.attrs,content) : doc
}

function enterProse(view,event,boundary,up=false) {
  const { doc, tr, schema } = view.state
  let adjacent = up ? doc.resolve(boundary).nodeBefore : doc.nodeAt(boundary)
  // Keep cell-document metadata immediately next to its table.
  if (up && isTableMarker(adjacent)) {
    boundary -= adjacent.nodeSize
    adjacent = doc.resolve(boundary).nodeBefore
  }
  let pos = boundary + (up ? -1 : 1)
  if (adjacent?.type.name !== 'paragraph' || adjacent.content.size) {
    tr.insert(boundary,schema.nodes.paragraph.create()).setMeta(landingLines,boundary).setMeta('addToHistory',false)
    pos = boundary + 1
  }
  event.preventDefault()
  event.stopPropagation()
  view.dispatch(tr.setSelection(TextSelection.create(tr.doc,pos)).scrollIntoView())
  view.focus()
}

function bindBlockExit(view) {
  const surface = view.dom.closest('.markdown-workspace') || view.dom
  const pointer = event => {
    if (!view.editable || view.composing || event.defaultPrevented || event.button !== 0 ||
        event.shiftKey || event.ctrlKey || event.altKey || event.metaKey) return
    const { doc } = view.state
    const bare = event.target.contains(view.dom)
    const last = doc.lastChild
    if (!last) return
    const blank = last.type.name === 'paragraph' && !last.content.size
    const start = blank ? doc.content.size - last.nodeSize : doc.content.size
    const line = blank && view.nodeDOM(start)
    if (!bare && !(line && line.contains(event.target))) return
    // A folded source may have no height. Respect its visible header or the
    // diagram below it, and leave buttons and the preview itself untouched.
    let previous = line ? line.previousElementSibling : view.dom.lastElementChild
    while (previous && !previous.offsetHeight) previous = previous.previousElementSibling
    if (previous && event.clientY >= previous.getBoundingClientRect().bottom) {
      if (isStandaloneBlock(doc.resolve(start).nodeBefore)) enterProse(view,event,start)
      return
    }
    if (!bare) return
    // Inspect the two boundaries nearest this click, not every block in a
    // long note. Only the actual margin between visible blocks is writable.
    const hit = view.posAtCoords({left:event.clientX,top:event.clientY})
    if (!hit) return
    const pos = doc.resolve(hit.pos)
    for (const edge of pos.depth ? [pos.before(1),pos.after(1)] : [pos.pos]) {
      const {nodeBefore,nodeAfter} = doc.resolve(edge)
      if (!nodeAfter || (!isStandaloneBlock(nodeBefore) && !isStandaloneBlock(nodeAfter))) continue
      const next = view.nodeDOM(edge)
      if (!next || !next.offsetHeight || event.clientY >= next.getBoundingClientRect().top) continue
      let prev = next.previousElementSibling
      while (prev && !prev.offsetHeight) prev = prev.previousElementSibling
      if (prev && event.clientY < prev.getBoundingClientRect().bottom) continue
      return enterProse(view,event,edge,!isStandaloneBlock(nodeBefore))
    }
  }
  const key = event => {
    if (!view.editable || view.composing || event.isComposing || event.keyCode===229 || event.defaultPrevented) return
    const combo = fromEvent(event)
    const exit = combo === defaults.exitCode
    const up = combo === 'arrowup'
    if (!exit && !up && combo !== 'arrowdown') return
    const { doc, selection } = view.state
    if (event.target === view.dom && selection instanceof NodeSelection) {
      if (selection.node.type.name === 'hr' && selection.$from.depth === 0)
        return enterProse(view,event,up ? selection.from : selection.to,up)
      const pos = selection.$from
      if (pos.depth === 1 && standaloneMedia(pos.parent))
        return enterProse(view,event,up ? pos.before(1) : pos.after(1),up)
      return
    }
    if (event.target === view.dom && selection.empty && selection instanceof TextSelection) {
      const { $head } = selection
      if (!$head.depth) return
      const block = $head.node(1)
      if (block.type.name !== 'table' && !standaloneMedia(block)) return
      if (!exit) {
        // A Milkdown table cell contains exactly one paragraph. Preserve
        // normal navigation between rows and within wrapped or multiline cells.
        if (block.type.name === 'table' && $head.index(1) !== (up ? 0 : block.childCount-1)) return
        if (!view.endOfTextblock(up ? 'up' : 'down')) return
      }
      return enterProse(view,event,up ? $head.before(1) : $head.after(1),up)
    }
    const block = event.target.closest('.milkdown-code-block .cm-content')?.closest('.milkdown-code-block')
    if (!block) return
    const start = view.posAtDOM(block,0,-1)
    const node = doc.nodeAt(start)
    if (node?.type.name !== 'code_block' || doc.resolve(start).depth) return
    if (!exit) {
      const code = CodeEditorView.findFromDOM(event.target)
      if (!code || code.composing) return
      const { doc: source, selection: sel } = code.state
      if (sel.ranges.length !== 1 || !sel.main.empty ||
          source.lineAt(sel.main.head).number !== (up ? 1 : source.lines)) return
    }
    enterProse(view,event,up ? start : start+node.nodeSize,up)
  }
  surface.addEventListener('mousedown',pointer,true)
  view.dom.addEventListener('keydown',key,true)
  return () => {
    surface.removeEventListener('mousedown',pointer,true)
    view.dom.removeEventListener('keydown',key,true)
  }
}

// Crepe selects the entire paragraph on first entry into a different cell.
// Place a caret before its node view sees the click, preserving native drag selection.
function tablePointer(view, event) {
  if (!view.editable || event.button !== 0 || event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return
  const cell = event.target.closest('td,th')
  if (!cell || !view.dom.contains(cell) || event.target.closest('.cell-preview,button,input,a,.handle,.column-resize-handle')) return
  const {state} = view
  const formula = event.target.closest('[data-type="math_inline"]')
  if (formula) {
    const pos = view.posAtDOM(formula.parentNode, Array.prototype.indexOf.call(formula.parentNode.childNodes, formula))
    if (state.doc.nodeAt(pos)?.type.name !== 'math_inline') return
    event.preventDefault()
    event.stopPropagation()
    if (event.type === 'pointerdown') {
      view.focus()
      view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc,pos)))
      const focusSource = () => {
        if (view.isDestroyed || view.state.selection.from !== pos || !(view.state.selection instanceof NodeSelection)) return
        const source = view.dom.closest('.milkdown')?.querySelector('.milkdown-latex-inline-edit:not([data-show="false"]) .ProseMirror')
        if (!source || !source.offsetHeight) return
        source.focus({preventScroll:true})
        window.getSelection()?.collapse(source,source.childNodes.length)
      }
      requestAnimationFrame(() => requestAnimationFrame(focusSource))
    }
    return
  }
  if (event.type !== 'pointerdown' || view.composing) return
  const start = view.posAtDOM(cell,0)
  const end = view.posAtDOM(cell,cell.childNodes.length)
  if (state.selection instanceof TextSelection && state.selection.from > start && state.selection.to < end) return
  const hit = view.posAtCoords({left:event.clientX,top:event.clientY})
  const pos = Math.max(start+1,Math.min(end-1,hit?.pos ?? start+1))
  if (pos >= end || !state.doc.resolve(pos).parent.inlineContent) return
  view.dispatch(state.tr.setSelection(TextSelection.create(state.doc,pos)))
}

export default function DocumentMarkdown({ owner, fileKey, ref, text, onChange, openLink, readOnly, outline, focusMode, typewriter, loadCanvas, openCanvas, openDocument, desktop, images }) {
  const locale = useLanguage()
  const [initialText] = useState(text)
  const [failed, setFailed] = useState(false)
  const [summary, setSummary] = useState({ headings: [], words: 0 })
  const host = useRef(null)
  const shortcuts = useShortcuts()

  // Also refresh an already visible toolbar without disturbing the selection.
  useLayoutEffect(() => {
    host.current?.querySelector('[data-md-editor]')?.setAttribute('aria-label', loc('Markdown 文档','Markdown document'))
    host.current?.querySelectorAll('.milkdown-toolbar [data-toolbar-item]').forEach(button => {
      const id = toolbarCommands[button.dataset.toolbarItem]
      const labels = toolbarLabels[button.dataset.toolbarItem]
      if (!labels) return
      const label = loc(...labels)
      button.setAttribute('aria-label',label)
      if (!id) { button.title = label; return }
      button.title = shortcuts[id] ? label + ' (' + hint(id) + ')' : label
      if (shortcuts[id]) button.setAttribute('aria-keyshortcuts', ariaShortcut(id))
      else button.removeAttribute('aria-keyshortcuts')
    })
  }, [shortcuts,locale])

  const [cellMenu,setCellMenu]=useState(null)
  const instance = useRef(null)
  useLayoutEffect(() => {
    if (instance.current) refreshLanguage(instance.current)
  }, [locale])
  const options = useRef({ onChange, readOnly, focusMode, typewriter, loadCanvas, openCanvas, openLink, openDocument, desktop, images })

  useLayoutEffect(() => {
    const modeChanged = options.current.focusMode !== focusMode || options.current.typewriter !== typewriter
    options.current = { onChange, readOnly, focusMode, typewriter, loadCanvas, openCanvas, openLink, openDocument, desktop, images }
    const editor = instance.current
    if (!editor) return
    if (editor.readonly !== readOnly) editor.setReadonly(readOnly)
    if (modeChanged) editor.editor.action(ctx => {
      const view = ctx.get(editorViewCtx)
      view.dispatch(view.state.tr.setMeta('markdownViewMode', true))
    })
  }, [onChange, readOnly, focusMode, typewriter, loadCanvas, openCanvas, openLink, openDocument, desktop, images])

  useImperativeHandle(ref, () => ({
    contextAt(_hit,point){
      return instance.current?.editor.action(ctx=>{
        const view=ctx.get(editorViewCtx)
        const hit=view.posAtCoords({left:point.x,top:point.y})
        const sel=view.state.selection
        if(hit&&(sel.empty||hit.pos<sel.from||hit.pos>sel.to))
          view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(hit.pos))))
        view.focus()
        return view.state.selection.empty?'caret':'selected'
      })
    },
    selectAll(){
      instance.current?.editor.action(ctx=>{
        const view=ctx.get(editorViewCtx)
        selectAll(view.state,view.dispatch)
        view.focus()
      })
    },
    format(action){
      instance.current?.editor.action(ctx=>{
        const view=ctx.get(editorViewCtx)
        const mark=view.state.schema.marks[{bold:'strong',italic:'emphasis',code:'inlineCode'}[action]]
        if(mark&&view.editable)toggleMark(mark)(view.state,view.dispatch)
        view.focus()
      })
    },
    imageTarget(point = null) {
      const editor = instance.current
      if (!editor || options.current.readOnly) return null
      return editor.editor.action(ctx => documentImageTarget(ctx.get(editorViewCtx), point,
        () => editor === instance.current && !options.current.readOnly))
    },
    insertTable(rows,cols) {
      return instance.current?.editor.action(ctx=>{
        const view=ctx.get(editorViewCtx)
        if(!view.editable)return false
        const {selection,tr}=view.state
        const pos=selection.$to
        const blank=pos.depth===1 && pos.parent.type.name==='paragraph' && !pos.parent.content.size
        const end=pos.depth?pos.after(1):pos.pos
        const start=blank?pos.before(1):end
        tr.replaceWith(start,end,createTable(ctx,rows,cols))
        tr.setSelection(TextSelection.create(tr.doc,start+4))
        view.dispatch(tr.scrollIntoView())
        view.focus()
        return true
      })
    },
    codeBlock(){
      return instance.current?.editor.action(ctx=>{
        const view=ctx.get(editorViewCtx)
        if(!view.editable)return false
        const {schema,selection,tr}=view.state
        const pos=selection.$to
        const blank=pos.depth===1&&pos.parent.type.name==='paragraph'&&!pos.parent.content.size
        const end=pos.depth?pos.after(1):pos.pos
        const start=blank?pos.before(1):end
        tr.replaceWith(start,end,schema.nodes.code_block.create({language:''}))
        tr.setSelection(TextSelection.create(tr.doc,start+1))
        view.dispatch(tr.scrollIntoView())
        view.focus()
        return true
      })
    },
    insertBlock(language, source) {
      return instance.current?.editor.action(ctx => {
        const view = ctx.get(editorViewCtx)
        const { schema, selection } = view.state
        if (!source || options.current.readOnly && language !== 'canvas') return false
        const block = schema.nodes.code_block.create({ language }, schema.text(source))
        const position = selection.$to.depth ? selection.$to.after(1) : selection.to
        view.dispatch(view.state.tr.insert(position, block).scrollIntoView())
        view.focus()
        return true
      })
    },
  }), [])

  useEffect(() => {
    const mount = document.createElement('div')
    host.current.append(mount)
    const match = frontMatter.exec(initialText)
    const prefix = match?.index === 0 && /^\w[\w-]*\s*:/m.test(match[0]) ? match[0] : ''
    const editor = new Crepe({
      root: mount,
      defaultValue: initialText.slice(prefix.length),
      features: { [Feature.ImageBlock]: false, [Feature.Latex]: true },
      featureConfigs: {
        [Feature.CodeMirror]: { extensions: [replaceSelectedCode] },
        [Feature.Toolbar]: { buildToolbar },
        [Feature.Latex]: { katexOptions: { trust:false, maxSize:30, maxExpand:1000, strict:'ignore' } },
        [Feature.Placeholder]: { mode: 'doc', text: loc('开始输入 Markdown','Start typing Markdown') },
        [Feature.LinkTooltip]: { inputPlaceholder: loc('粘贴链接','Paste a link') },
        [Feature.BlockEdit]: { buildMenu },
      },
    })

    let disposed = false
    let baseline
    let scrollFrame, viewport
    const diagrams = new Map()
    const folds = { doc:null, keys:new Map() }
    editor.editor.config(ctx => {
      ctx.update(uploadConfig.key, config => ({ ...config, uploader: async () => [] }))
    }).use(richMath).use(highlights).use($inputRule(richFenceRule)).use($prose(ctx => new Plugin({
      key: landingLines,
      state: { init: () => [], apply: mapLandingLines },
      props: {
        nodeViews: { image: node => documentImageView(node, options.current.images) },
        handlePaste: pasteFormula,
        handleKeyDown(view, event) {
          if (!view.editable || view.composing || fromEvent(event) !== defaults.link) return false
          return event.repeat || ctx.get(commandsCtx).call(toggleLinkCommand.key)
        },
        handleScrollToSelection: () => viewport?.handleScroll() ?? false,
        decorations: state => editorDecorations(state, {
          ...options.current, fileKey, folds, diagrams,
          editing: mount.contains(document.activeElement) && document.activeElement.matches('.ProseMirror,.cm-content'),
          addCells:(state,items)=>cellWidgets(state,items,owner,ctx,options,setCellMenu),
          openCanvas: path => options.current.openCanvas?.(path),
        }),
      },
      view: editorView => {
        viewport = markdownViewport(editorView, () => options.current.typewriter)
        const removeCellMenu=bindCellMenu(editorView)
        const removeBlockExit=bindBlockExit(editorView)
        const capture = event => tablePointer(editorView,event)
        const nativeHistory = event => {
          if (event.defaultPrevented || !editorView.hasFocus() || !editorView.editable || editorView.composing) return
          const command = event.detail === 'redo' ? redo : undo
          if (command(editorView.state,editorView.dispatch)) event.preventDefault()
        }
        window.addEventListener('studio-history-key',nativeHistory)
        editorView.dom.addEventListener('pointerdown',capture,true)
        editorView.dom.addEventListener('mousedown',capture,true)
        return {
          destroy() {
            removeCellMenu()
            removeBlockExit()
            viewport?.destroy()
            window.removeEventListener('studio-history-key',nativeHistory)
            editorView.dom.removeEventListener('pointerdown',capture,true)
            editorView.dom.removeEventListener('mousedown',capture,true)
          },
          update(view, previous) {
            if (disposed || baseline === undefined) return
            if (view.hasFocus()) remember(fileKey,{caret:view.state.selection.head})
            const changed = !view.state.doc.eq(previous.doc)
            if (changed) {
              for (const update of diagrams.values()) update()
              viewport?.update()
              const markdown = ctx.get(serializerCtx)(withoutLandingLines(view.state))
              options.current.onChange(markdown === baseline ? initialText : prefix + markdown)
              setSummary(documentSummary(view.state.doc))
            }
            if (options.current.typewriter) {
              cancelAnimationFrame(scrollFrame)
              scrollFrame = requestAnimationFrame(() => {
                const surface = view.dom.closest('.markdown-workspace')
                if (!surface || !options.current.typewriter) return
                const caret = view.coordsAtPos(view.state.selection.head)
                const bounds = surface.getBoundingClientRect()
                surface.scrollTop += (caret.top + caret.bottom) / 2 - (bounds.top + bounds.height / 2)
              })
            }
          },
        }
      },
    })))

    editor.setReadonly(true)
    let stopTracking, restoreFrame
    const ready = editor.editor.remove(createCodeBlockInputRule).then(() => editor.create())
    ready.then(() => {
      if (disposed) return
      // Let Crepe's trailing paragraph plugin run before taking the baseline.
      // Focusing the empty line alone must not modify or autosave the note.
      editor.editor.action(ctx => {
        const view = ctx.get(editorViewCtx)
        if (!['paragraph','heading'].includes(view.state.doc.lastChild?.type.name))
          view.dispatch(view.state.tr.setMeta('addToHistory',false))
      })
      baseline = editor.getMarkdown()
      setSummary(editor.editor.action(ctx => documentSummary(ctx.get(editorViewCtx).state.doc)))
      instance.current = editor
      editor.setReadonly(options.current.readOnly)
      const field = mount.querySelector('.ProseMirror')
      const pos = recall(fileKey).caret
      if (Number.isInteger(pos)) editor.editor.action(ctx => {
        const view = ctx.get(editorViewCtx)
        view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(Math.min(pos,view.state.doc.content.size)))))
      })
      restoreFrame = requestAnimationFrame(() => {
        if (!disposed) stopTracking = trackSurface(field?.closest('.markdown-workspace'),fileKey,'markdown')
      })
      field?.setAttribute('data-md-editor', '')
      field?.setAttribute('role', 'textbox')
      field?.setAttribute('aria-label', loc('Markdown 文档','Markdown document'))
      field?.setAttribute('aria-multiline', 'true')
    }).catch(() => {
      if (!disposed) {
        mount.remove()
        setFailed(true)
      }
    })

    return () => {
      disposed = true
      cancelAnimationFrame(restoreFrame)
      stopTracking?.()
      cancelAnimationFrame(scrollFrame)
      instance.current = null
      mount.remove()
      void ready.then(() => editor.destroy()).catch(() => {})
    }
  }, [initialText,fileKey,owner])

  function jumpToHeading({position}) {
    instance.current?.editor.action(ctx => {
      const view = ctx.get(editorViewCtx)
      const selection = TextSelection.near(view.state.doc.resolve(position + 1))
      view.dispatch(view.state.tr.setSelection(selection).scrollIntoView())
      view.focus()
    })
  }

  if (failed) return <div className="document-markdown">
    <p role="status">{loc('此文档无法在可视化编辑器中打开。请使用「查看源码」编辑。','This document could not open in the visual editor. Choose “View source” to edit it.')}</p>
  </div>

  return <div className="markdown-editor-layout">
    <div className={`document-markdown ${focusMode ? 'markdown-focus' : ''} ${typewriter ? 'markdown-typewriter' : ''}`}
      ref={host} onClickCapture={event => {
        const link = event.target.closest('a[href]')
        if (!link) return
        event.preventDefault()
        if (link.closest('.ProseMirror') && !event.ctrlKey && !event.metaKey) return
        const url = webUrl(link.getAttribute('href'))
        if (url) openLink(url)
      }} />
    {cellMenu && <CellDialog entry={cellMenu} close={()=>setCellMenu(null)}/>}
    {outline&&<HeadingIndex host={outline} fileKey={fileKey} entries={summary.headings} root={host}
      getTargets={()=>instance.current?.editor.action(ctx=>{
        const view=ctx.get(editorViewCtx)
        return summary.headings.map(h=>view.nodeDOM(h.position))
      })??[]} jump={jumpToHeading}/>}
    <div className="markdown-document-count">{summary.words.toLocaleString(locale)} {loc('字词',summary.words===1?'word':'words')}</div>
  </div>
}
