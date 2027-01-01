import {t as loc,language as uiLanguage,useLanguage} from './i18n.js'
import { useLayoutEffect, useRef, useState } from 'react'
import Icon from './Icons'
import { FolderMark } from './FileIcon'
import './ProjectBar.css'

function Unsaved() {
  useLanguage()
  return <span className="project-unsaved" role="img" title={loc("有未保存的更改",'Unsaved changes')} aria-label={loc("有未保存的更改",'Unsaved changes')} />
}

function ProjectList({ recentOnly, projects, recent, current, locked, onChoose, onDismiss }) {
  useLanguage()
  const opened = new Map(projects.map(project => [project.root, project]))
  const groups = recentOnly
    ? [[loc('最近项目','Recent projects'), recent.map(item => opened.get(item.root) ?? item)]]
    : [[loc('已打开','Open'), projects], [loc('最近项目','Recent projects'), recent.filter(item => !opened.has(item.root))]]
  const [query, setQuery] = useState('')
  const term = query.trim().toLowerCase()
  const matches = groups.map(([label, entries]) => [label, entries.filter(({ name, root }) =>
    !term || name.toLowerCase().includes(term) || root.toLowerCase().includes(term)
  )]).filter(([, entries]) => entries.length)

  function navigate(event) {
    event.stopPropagation()
    if (event.nativeEvent.isComposing) return
    if (event.key === 'Escape') {
      event.preventDefault()
      onDismiss()
    } else if (event.key === 'Enter' && event.target.tagName === 'INPUT') {
      event.preventDefault()
      event.currentTarget.querySelector('li button:enabled')?.click()
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const items = [...event.currentTarget.querySelectorAll('input, li button:enabled')]
      const step = event.key === 'ArrowDown' ? 1 : -1
      items[(items.indexOf(event.target) + step + items.length) % items.length].focus()
    }
  }

  return <section className="project-list" aria-label={loc("项目列表",'Projects')} onKeyDown={navigate}
    onBlur={event => {
      if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) onDismiss(false)
    }}>
    <label className="project-filter">
      <Icon name="search" size={16} />
      <input autoFocus value={query} aria-label={loc("搜索项目",'Search projects')} placeholder={loc("搜索项目名称或路径",'Search by project name or path')}
        onChange={event => setQuery(event.target.value)} />
    </label>
    <div className="project-results">
      {matches.map(([label, entries]) => <div key={label}>
        <h2>{label}<span>{entries.length}</span></h2>
        <ul>{entries.map(({ root, name, dirty }) => <li key={root}>
          <button type="button" title={root} aria-current={root === current ? 'true' : undefined}
            disabled={locked} onClick={() => {
              onDismiss(root === current)
              if (root !== current) onChoose({ folder: root })
            }}>
            <FolderMark root={root} />
            <span className="project-details"><strong>{name}</strong><small dir="rtl"><bdi>{root}</bdi></small></span>
            {dirty && <Unsaved />}
            {root === current && <Icon name="check" size={16} />}
          </button>
        </li>)}</ul>
      </div>)}
      {!matches.length && <p>{term ? loc('没有匹配的项目','No matching projects') : loc('打开或新建项目后，它会出现在这里。','Open or create a project to see it here.')}</p>}
    </div>
  </section>
}

export function ProjectPicker({ recentOnly, expanded, setExpanded, ...list }) {
  useLanguage()
  const trigger = useRef(null)
  const label = recentOnly ? loc('最近项目','Recent projects') : loc('切换项目','Switch projects')
  return <div className={recentOnly ? 'project-history' : 'project-switch'}>
    <button type="button" ref={trigger} title={label} aria-label={label} aria-expanded={expanded}
      onMouseDown={event => event.preventDefault()} onClick={() => setExpanded(!expanded)}>
      <Icon name={recentOnly ? 'clock' : 'chevronDown'} size={recentOnly ? 17 : 15} />
    </button>
    {expanded && <ProjectList recentOnly={recentOnly} {...list}
      onDismiss={(focus = true) => { setExpanded(false); if (focus) trigger.current?.focus() }} />}
  </div>
}

export default function ProjectBar({ onClose, ...picker }) {
  useLanguage()
  const { projects, current, locked, onChoose } = picker
  const rail = useRef(null)
  const bar = useRef(null)
  useLayoutEffect(() => {
    const nav = rail.current
    const container = bar.current
    function layout() {
      if (!container.clientWidth) return
      // Leave room for the picker and for a whole number of scrollable tabs.
      const slots = Math.max(1, Math.floor((container.clientWidth - 34) / 114))
      nav.style.setProperty('--slots', slots)
      nav.classList.toggle('paged', projects.length > slots)
      const active = nav.querySelector('[aria-current=true]')?.parentElement
      if (!active || !nav.classList.contains('paged')) return
      const step = nav.children[1].offsetLeft - nav.firstChild.offsetLeft
      const index = [...nav.children].indexOf(active)
      const first = Math.round(nav.scrollLeft / step)
      const start = Math.min(index, Math.max(first, index - slots + 1))
      nav.scrollTo({ left: nav.children[start].offsetLeft - nav.firstChild.offsetLeft, behavior: 'instant' })
    }
    layout()
    const observer = new ResizeObserver(layout)
    observer.observe(container)
    return () => observer.disconnect()
  }, [current, projects.length])

  return <div className="project-bar" ref={bar}>
    <div className="project-track">
      <nav className="project-tabs" aria-label={loc("已打开的项目",'Open projects')} ref={rail} onWheel={event => {
        const nav = event.currentTarget
        if (!nav.classList.contains('paged') || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return
        const step = nav.children[1].offsetLeft - nav.firstChild.offsetLeft
        nav.scrollBy({ left: Math.sign(event.deltaY) * step, behavior: 'auto' })
      }}>
        {projects.map(project => {
          const active = current === project.root
          return <div key={project.root} className="project-tab">
            <button type="button" className="project-link" title={project.root} disabled={locked}
              aria-current={active ? 'true' : undefined} aria-expanded={active ? picker.expanded : undefined}
              onMouseDown={event => { if (active) event.preventDefault() }}
              onClick={() => {
                if (active) picker.setExpanded(!picker.expanded)
                else onChoose({ folder: project.root })
              }}>
              <FolderMark root={project.root} />
              <span className="project-name">{project.name}</span>
              {project.dirty && <Unsaved />}
            </button>
            <button type="button" className="project-tab-close" disabled={locked}
              aria-label={(uiLanguage()==='en'?`Close ${project.name}`:`关闭 ${project.name}`)} title={(uiLanguage()==='en'?`Close ${project.name}`:`关闭 ${project.name}`)} onClick={() => onClose(project.root)}>
              <Icon name="close" size={13} />
            </button>
          </div>
        })}
      </nav>
      <ProjectPicker {...picker} />
    </div>
  </div>
}
