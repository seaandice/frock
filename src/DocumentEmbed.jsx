import {language as uiLanguage,t as loc,useLanguage} from './i18n.js'
import { useEffect, useMemo, useState } from 'react'
import NoteContents from './NoteContents'
import Icon from './Icons'
import { requestWorkspace } from './workspaceBridge'

const frontMatter = /^---[ \t]*\r?\n[\s\S]*?^(?:---|\.\.\.)[ \t]*(?:\r?\n|$)(?:\r?\n)*/m
const RENDER_LIMIT = 40000
const nameOf = path => path.split('/').at(-1)

export default function DocumentEmbed({ cell, path, images, desktop, openDocument }) {
  useLanguage()
  const pictures=useMemo(()=>images?.forPath(path),[images,path])
  const [expanded,expand]=useState(false)
  const [state, setState] = useState({ status: 'loading', path: null })
  useEffect(() => {
    let active = true
    const render=({text})=>{
      if (!active) return
      const match = frontMatter.exec(text)
      const body = match?.index === 0 && /^\w[\w-]*\s*:/m.test(match[0]) ? text.slice(match[0].length) : text
      const truncated = body.length > RENDER_LIMIT
      setState({ status: 'ready', path, text: truncated ? body.slice(0, RENDER_LIMIT) : body, truncated })
    }
    const update=e=>{if(e.detail.path===path)render(e.detail)}
    window.addEventListener('frock-doc-saved',update)
    requestWorkspace(desktop, 'workspaceRead', {path}).then(render).catch(() => { if (active) setState({ status: 'missing', path }) })
    return () => { active = false;window.removeEventListener('frock-doc-saved',update) }
  }, [desktop, path])

  const loading = state.path !== path || state.status === 'loading'
  const open = () => openDocument?.(path)
  return <figure className="markdown-embedded-document" contentEditable={false} data-expanded={expanded} onClick={cell?undefined:open}
    title={(uiLanguage()==='en'?`Open ${nameOf(path)} on the right`:`点击在右侧打开 ${nameOf(path)}`)}>
    <figcaption>
      <Icon name="note" size={14} />
      {cell?<button className="cell-title" type="button" onClick={open}>{nameOf(path)} ↗</button>:<span>{nameOf(path)}</span>}
      {!cell&&<button type="button" onClick={event => { event.stopPropagation(); open() }}>{loc('在右侧打开','Open on the right')}</button>}
    </figcaption>
    {loading ? <p className="markdown-embedded-document-message" role="status">{loc('正在读取文档…','Loading document…')}</p> :
      state.status === 'missing' ? <p className="markdown-embedded-document-message">{loc('无法读取这个文档，请检查文件路径。','Cannot open this document. Check the file path.')}</p> :
      !state.text.trim() ? <p className="markdown-embedded-document-message">{loc('文档还没有内容。','This document is empty.')}</p> :
      <div className="markdown-embedded-document-body">
        <NoteContents images={pictures} raw={state.text}/>
      </div>}
    {cell&&<button type="button" aria-expanded={expanded} className="cell-expand" onClick={()=>expand(!expanded)}>{expanded?loc('收起预览','Collapse preview'):loc('展开预览','Expand preview')}</button>}
    {state.truncated && <p className="markdown-embedded-document-note">{loc('内容较长，已截断预览。点击在右侧阅读全文。','Preview truncated. Click to read the full document on the right.')}</p>}
  </figure>
}