import {t} from './i18n.js'
import {pageWheel, recall, remember} from './readingPosition'
import { memo, useEffect, useRef, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import {remarkFormulas} from './remarkFormulas'
import {FormulaNode} from './Formula'
import remarkGfm from 'remark-gfm'
import Icon from './Icons'
import { requestWorkspace } from './workspaceBridge'

const folderOf = path => path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '.'
const nameOf = path => path.split('/').at(-1)
const frontMatter = /^---[ \t]*\r?\n[\s\S]*?^(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/m

function remarkHighlight() {
  function visit(node) {
    if (!node.children) return
    node.children = node.children.flatMap(child => {
      if (child.type !== 'text') {
        visit(child)
        return [child]
      }
      return child.value.split(/(?<!=)==([^=\n]+)==(?!=)/g).map((value,i) =>
        i%2 ? {type:'highlight',data:{hName:'mark'},children:[{type:'text',value}]} : {type:'text',value})
    })
  }
  return visit
}

function remarkExcerpt() {
  return tree => {
    tree.children = tree.children.filter(node => !['definition', 'footnoteDefinition', 'html'].includes(node.type)).slice(0, 2)
  }
}

const blockPlugins = [remarkGfm, remarkFormulas, remarkHighlight]
const excerptPlugins = [...blockPlugins, remarkExcerpt]
const blockElements = {
  'frock-math': FormulaNode,
  a: ({children}) => <span className="markdown-link">{children}</span>,
  img: ({alt}) => <span>{alt || t("图片", "Image")}</span>,
  input: ({checked}) => <span>{checked ? '☑' : '☐'}</span>,
}

export const BlockMarkdown = memo(function BlockMarkdown({text}) {
  return <div className="block-caption markdown">
    <ReactMarkdown remarkPlugins={blockPlugins} skipHtml components={blockElements}>{text}</ReactMarkdown>
  </div>
})
const previewSizes = () => ({ compact: t("紧凑", "Compact"), standard: t("标准", "Standard"), expanded: t("宽松", "Spacious") })

export function DocumentFilePicker({ desktop, folder, startPath, linkedPaths, onChoose, kind, format }) {
  const [path, setPath] = useState(startPath)
  const [listing, setListing] = useState(null)

  useEffect(() => {
    let active = true
    requestWorkspace(desktop, 'workspaceList', { path }).then(result => {
      if (active) setListing({ path, entries: result.folder.entries })
    }).catch(() => {
      if (active) setListing({ path, error: true })
    })
    return () => { active = false }
  }, [desktop, folder, path])

  const entries = listing?.path === path && listing.entries?.filter(entry => ['folder', kind].includes(entry.kind))
  return <div className="markdown-picker">
      <div className="markdown-picker-path" title={path}>{path === '.' ? folder.name : path}</div>
      {path !== '.' && <button type="button" onClick={() => setPath(folderOf(path))}>{t("返回上一级", "Go up")}</button>}
      {entries ? <div className="markdown-picker-list">
        {entries.length ? entries.map(entry => <button key={entry.path} type="button" title={entry.name}
          disabled={entry.kind === kind && linkedPaths.has(entry.path)}
          onClick={() => entry.kind === 'folder' ? setPath(entry.path) : onChoose(entry.path)}>
          <Icon name={entry.kind === 'folder' ? 'open' : 'note'} size={14} />
          <span>{entry.name}</span>
        </button>) : <p className="markdown-picker-status">{t("这里没有", "No")} {format} {t("文件或子文件夹。", "files or subfolders here.")}</p>}
      </div> : <p className="markdown-picker-status" role="status">
        {listing?.path === path && listing.error ? t("无法读取这个文件夹。", "Could not read this folder.") : t("正在读取文件…", "Reading file…")}
      </p>}
    </div>
}

export function DocumentLinkSettings({ desktop, folder, links, onChange, onClose, kind = 'markdown' }) {
  const format = kind === 'pdf' ? 'PDF' : 'Markdown'
  const [picker, setPicker] = useState(null)
  const [selectedPath, setSelectedPath] = useState(null)
  const selected = links.find(link => link.path === selectedPath) ?? links[0]

  return <>
    <button type="button" aria-expanded={picker === 'add'} disabled={!folder}
      onClick={() => setPicker(previous => previous === 'add' ? null : 'add')}>
      <Icon name="link" size={16} />{`${links.length ? t("添加", "Add") : t("链接", "Link")} ${format}${t(" 文件", " file")}`}
    </button>
    {!folder && <p className="markdown-picker-status">{t("打开项目文件夹后即可链接文件。", "Open a project folder to link files.")}</p>}
    {picker && folder && <DocumentFilePicker kind={kind} format={format} key={picker === 'replace' ? selected?.path : 'add'}
      desktop={desktop} folder={folder} startPath={picker === 'replace' && selected ? folderOf(selected.path) : '.'}
      linkedPaths={new Set(links.map(link => link.path))} onChoose={path => {
        const next = picker === 'replace' && selected ?
          links.map(link => link === selected ? { ...link, path } : link) : [...links, { path }]
        onChange(next)
        onClose()
      }} />}
    {selected && <div className="markdown-linked-settings">
      <label>{t("已链接的", "Linked")} {format}
        <select value={selected.path} onChange={event => {
          setSelectedPath(event.target.value)
          if (picker === 'replace') setPicker(null)
        }}>
          {links.map(link => <option key={link.path} value={link.path}>{link.path}</option>)}
        </select>
      </label>
      <label>{t("摘录大小", "Excerpt size")}
        <select value={Number.isSafeInteger(selected.height) && selected.height >= 0 ? 'custom' :
          Object.hasOwn(previewSizes(), selected.size) ? selected.size : 'standard'}
          onChange={event => {
            const size = event.target.value
            onChange(links.map(link => link === selected ?
              { ...link, size: size === 'standard' ? undefined : size, height: undefined } : link))
          }}>
          <option value="custom" disabled>{t("自定义高度", "Custom height")}</option>
          {Object.entries(previewSizes()).map(([size, label]) => <option key={size} value={size}>{label}</option>)}
        </select>
      </label>
      <button type="button" disabled={!folder} aria-expanded={picker === 'replace'}
        onClick={() => setPicker(previous => previous === 'replace' ? null : 'replace')}>{t("更换", "Replace")} {format} {t("链接", "Link")}</button>
      <button type="button" onClick={() => {
        onChange(links.filter(link => link !== selected))
        onClose()
      }}>{t("解除", "Unlink")} {format} {t("链接", "Link")}</button>
    </div>}
  </>
}

export function MarkdownPreviewStack({ multiple, children }) {
  return <div
    className="markdown-card-stack web-preview-content"
    tabIndex={multiple ? 0 : undefined} aria-label={t("文件预览列表", "File previews")} onKeyDown={event => {
      if (event.target === event.currentTarget && ['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End'].includes(event.key)) {
        event.stopPropagation()
      }
    }}>
    {children}
  </div>
}

export function DocumentCardPreview({ desktop, root, path, size, height, zoom, onOpen, onResize, kind = 'markdown' }) {
  const pdf = kind === 'pdf'
  const format = pdf ? 'PDF' : 'Markdown'
  const previewKey = 'preview:' + root + '/' + path
  const [page, setPage] = useState(() => pdf ? recall(previewKey).page ?? 1 : 1)
  const wheel = useRef({})
  const [preview, setPreview] = useState(null)
  const [draftHeight, setDraftHeight] = useState(null)
  const body = useRef(null)
  const drag = useRef(null)

  useEffect(() => {
    const el = body.current
    if (!el || !pdf || !preview?.pages) return
    remember(previewKey,{page:preview.page})
    const turn = event => pageWheel(wheel.current,event,preview.page,preview.pages,page !== preview.page,setPage)
    el.addEventListener('wheel',turn,{passive:false})
    return () => el.removeEventListener('wheel',turn)
  },[pdf,page,preview,previewKey])

  function resizeBounds(handle) {
    const panel = handle.parentElement
    const viewport = panel.parentElement
    const current = body.current.offsetHeight
    const max = Math.max(0, viewport.clientHeight - (panel.offsetHeight - current))
    return { current, min: Math.min(28, max), max }
  }

  function clampHeight(value, { min, max }) {
    return Math.min(max, Math.max(min, Math.round(value)))
  }

  function startResize(event) {
    if (event.button !== 0 || drag.current) return
    event.preventDefault()
    const handle = event.currentTarget
    handle.focus({ preventScroll: true })
    drag.current = { ...resizeBounds(handle), y: event.clientY, id: event.pointerId, zoom }
    handle.setPointerCapture(event.pointerId)
  }

  function moveResize(event) {
    const start = drag.current
    if (start?.id !== event.pointerId || event.clientY === start.y && draftHeight === null) return
    setDraftHeight(clampHeight(start.current + (event.clientY - start.y) / start.zoom, start))
  }

  function finishResize(event) {
    const start = drag.current
    if (start?.id !== event.pointerId) return
    drag.current = null
    setDraftHeight(null)
    if (event.type === 'pointerup' && event.clientY !== start.y) {
      const next = clampHeight(start.current + (event.clientY - start.y) / start.zoom, start)
      if (next !== start.current) onResize(next)
    }
  }

  function resizeWithKey(event) {
    const handle = event.currentTarget
    if (event.key === 'Escape' && drag.current) {
      const id = drag.current.id
      finishResize({ pointerId: id, type: 'pointercancel' })
      if (handle.hasPointerCapture(id)) handle.releasePointerCapture(id)
    } else if (!drag.current && ['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) {
      const bounds = resizeBounds(handle)
      const step = event.shiftKey ? 16 : 4
      const delta = { ArrowUp: -step, ArrowDown: step, Home: -Infinity, End: Infinity }[event.key]
      const next = clampHeight(bounds.current + delta, bounds)
      if (next !== bounds.current) onResize(next)
    } else return
    event.preventDefault()
    event.stopPropagation()
  }

  useEffect(() => {
    if (!desktop || !root) return
    let version = 0
    let active = true
    function refresh() {
      const request = ++version
      requestWorkspace(desktop, pdf ? 'workspacePdfPreview' : 'workspaceMarkdownPreview', { root, path, page }).then(result => {
        if (active && version === request) {
          setPreview(result)
          if (pdf && result.page !== page) setPage(result.page)
        }
      }).catch(() => {
        if (active && version === request) setPreview({ missing: true })
      })
    }
    function receive({ detail }) {
      if (detail.root !== root) return
      if ((detail.action === 'workspaceSave' && detail.path === path) ||
        (detail.action === 'workspaceChanged' && detail.changes.some(change => change.path === folderOf(path)))) refresh()
    }
    refresh()
    window.addEventListener('canvas-result', receive)
    window.addEventListener('focus', refresh)
    return () => {
      active = false
      window.removeEventListener('canvas-result', receive)
      window.removeEventListener('focus', refresh)
    }
  }, [desktop, root, path, pdf, page])

  const match = preview?.text && frontMatter.exec(preview.text)
  const text = match?.index === 0 && /^\w[\w-]*\s*:/m.test(match[0]) ? preview.text.slice(match[0].length) : preview?.text
  const customHeight = draftHeight ?? (Number.isSafeInteger(height) && height >= 0 ? height : null)
  return <section className="markdown-card-preview" aria-label={`${t("链接的 ", "Linked ")}${format}${t(" 文档", " document")}`} onPointerDown={event => event.stopPropagation()}>
    <button type="button" className="markdown-card-open" title={path} disabled={!desktop || !root || preview?.missing}
      aria-label={`${t("打开 ", "Open ")}${format}${t(" 文件 ", " file ")}${nameOf(path)}`} onClick={() => onOpen(preview?.page ?? 1)}>
      <Icon name="note" size={16} />
      <span>{nameOf(path)}</span>
      <Icon name="external" size={14} />
    </button>
    {pdf && preview?.pages > 1 && <div className="pdf-card-pages">
      <button type="button" aria-label={t("上一页", "Previous page")} disabled={page <= 1 || page !== preview.page}
        onClick={() => setPage(preview.page - 1)}><Icon name="chevronLeft" size={13} /></button>
      <span>{preview.page} / {preview.pages}</span>
      <button type="button" aria-label={t("下一页", "Next page")} disabled={page >= preview.pages || page !== preview.page}
        onClick={() => setPage(preview.page + 1)}><Icon name="chevronRight" size={13} /></button>
    </div>}
    <div ref={body} className={`markdown-card-body${pdf ? ' pdf-card-body' : ''}`} data-size={size} aria-label={`${format}${t(" 预览", " Preview")}`}
      style={customHeight === null ? undefined : { '--markdown-preview-height': `${customHeight}px` }}>
      {!root || !desktop ? <p className="markdown-card-message">{t("打开项目文件夹以查看预览。", "Open a project folder to see previews.")}</p> :
        !preview ? <p className="markdown-card-message">{t("正在读取预览…", "Loading preview…")}</p> :
        preview.missing ? <p className="markdown-card-message">{t("文件无法读取，可在右键菜单中更换链接。", "Cannot read this file. Right-click to replace the link.")}</p> :
        pdf ? <img src={preview.image} alt={`${nameOf(path)}${t("，第 ", ", page ")}${preview.page}${t(" 页", " ")}`} /> :
        !text?.trim() ? <p className="markdown-card-message">{t("文档还没有内容。", "This document is empty.")}</p> :
        <ReactMarkdown remarkPlugins={excerptPlugins} skipHtml components={{
          'frock-math': FormulaNode,
          a: ({ children }) => <span>{children}</span>,
          img: ({ alt }) => <span className="markdown-card-message">{alt || t("图片", "Image")}</span>,
        }}>{text}</ReactMarkdown>}
    </div>
    <div className="markdown-card-resize" role="separator" aria-orientation="horizontal"
      aria-label={`${t("调整 ", "Adjust ")}${format}${t(" 预览高度", " preview height")}`} title={t("拖动调整摘录高度", "Drag to resize the excerpt")} tabIndex={0}
      onPointerDown={startResize} onPointerMove={moveResize} onPointerUp={finishResize}
      onPointerCancel={finishResize} onLostPointerCapture={finishResize} onKeyDown={resizeWithKey}
      onDoubleClick={event => event.stopPropagation()} />
  </section>
}
