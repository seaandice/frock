import {t as loc,language as uiLanguage,useLanguage} from './i18n.js'
import {titleWithKey} from './shortcuts'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Icon from './Icons'
import FileIcon from './FileIcon'
import PhotoInbox from './PhotoInbox'
import {NavSearch} from './Sidebar'
import {moveAmong} from './navigator'
import {recall,remember} from './readingPosition'
import { requestWorkspace } from './workspaceBridge'
import {chooseDiagram,diagramPayload,diagramTitle} from './diagramChoices'
import {LogicChoices} from './LogicModePicker'
import './ProjectTree.css'

const storageKey = 'moyu-tree-state'
const recentLimit = 8
const emptyUi = { pinned: [], recent: [] }

const parentFolder = path => path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '.'
const leaf = path => path.split('/').at(-1)
const movedPath = (path, from, to) => path === from || path.startsWith(`${from}/`) ? `${to}${path.slice(from.length)}` : path
const under = (path, root) => path === root || path.startsWith(`${root}/`)
const folderLabel = path => path === '.' ? loc('项目根目录','Project root') : path

function splitName(name, directory) {
  if (!directory && /\.logic\.canvas$/i.test(name)) return {displayName:name.slice(0,-13),extension:name.slice(-12)}
  const dot = name.lastIndexOf('.')
  const extension = directory || dot < 1 ? '' : name.slice(dot + 1)
  return { displayName: extension ? name.slice(0, -(extension.length + 1)) : name, extension }
}

function readStore(desktop) {
  if (desktop) return window.canvasInitial?.tree ?? {}
  try {
    const value = JSON.parse(localStorage.getItem(storageKey))
    return value && typeof value === 'object' ? value : {}
  } catch {
    return {}
  }
}

function writeStore(desktop, store) {
  if (desktop) desktop.postMessage(JSON.stringify({ action: 'workspaceTreeState', state: store }))
  else localStorage.setItem(storageKey, JSON.stringify(store))
}

function TreeSection({name,label,count,icon,folded,toggle,children,action}){
  return <section className="tree-section" data-section={name}>
    <h3>
      <button type="button" className="section-trigger" aria-expanded={!folded} onClick={()=>toggle(name)}>
        <Icon name="chevronRight" size={12}/>
        {icon&&<Icon name={icon} size={14}/>}<span>{label}</span><small>{count}</small>
      </button>
      {!folded&&action}
    </h3>
    {!folded&&children}
  </section>
}

const revealInFinder = entry => window.canvasInitial?.photoInbox && entry.kind !== 'folder' && /\.frock\.html$/i.test(entry.path)
const splitSupported = entry => !revealInFinder(entry) && ['canvas', 'markdown', 'code', 'pdf', 'office'].includes(entry.kind)

export default function ProjectTree({
  desktop, treeHost, folder, currentFile, selectedPath, routeRight, visible, blocked, navigationBlocked = blocked,
  onOpen, onOpenBeside, onNewBoard, onOpenProject, onRestoreDraft, onPathsChanged, onRenderMarkdown,
}) {
  useLanguage()
  const [listing, setListing] = useState(null)
  const [branches, setBranches] = useState(() => new Map())
  const [targetFolder, setTargetFolder] = useState('.')
  const [menu, setMenu] = useState(null)
  const [createMenu, setCreateMenu] = useState(false)
  const [photos, showPhotos] = useState(false)
  const [receivingUntil, setReceivingUntil] = useState(0)
  useEffect(() => {
    if (!receivingUntil) return
    const timeout = setTimeout(() => setReceivingUntil(0), Math.max(0, receivingUntil - Date.now()))
    return () => clearTimeout(timeout)
  }, [receivingUntil])
  const [treeEdit, setTreeEdit] = useState(null)
  const [moving, setMoving] = useState(null)
  const [removing, setRemoving] = useState(null)
  const [folders, setFolders] = useState(null)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [store, setStore] = useState(() => readStore(desktop))
  const [folds,setFolds]=useState(()=>recall('@ui').treeSections??{recent:true})
  const popup=useRef(null)
  const browser=useRef(null)
  const pendingFocus=useRef(null)
  const search = useRef(null)
  const root = folder?.root
  const ui = (root && store[root]) || emptyUi
  const currentFolder = listing?.base === folder ? listing.value : folder
  const treeBusy = busy || blocked
  const openBlocked = busy || navigationBlocked
  const searching = query.trim().length > 0
  const pinned = new Set(ui.pinned.map(entry => entry.path))
  const base=root?.replace(/\\/g,'/').replace(/\/$/,'')+'/'
  const absolute=currentFile?.path?.replace(/\\/g,'/')
  const selected=routeRight||visible?selectedPath:absolute?.startsWith(base)?absolute.slice(base.length):null

  async function run(operation) {
    setBusy(true)
    setNotice('')
    try {
      await operation()
    } catch (error) {
      setNotice(error.message)
    } finally {
      setBusy(false)
    }
  }

  function foldSection(name){
    const next={...folds,[name]:!folds[name]}
    setFolds(next)
    remember('@ui',{treeSections:next})
  }
  function filter(value){
    setResults(null)
    setQuery(value)
  }
  function rowFor(path){
    return browser.current?.querySelector('[data-section=project] [data-entry="'+CSS.escape(path)+'"]')
  }
  // Opening a directory temporarily disables the buttons. Focus after React
  // commits both the new branch and the enabled state, even for slow drives.
  useLayoutEffect(()=>{
    if(treeBusy||!pendingFocus.current)return
    const row=rowFor(pendingFocus.current)
    pendingFocus.current=null
    if(!row||!row.getClientRects().length)return
    row.scrollIntoView({block:'nearest',inline:'nearest'})
    row.focus({preventScroll:true})
  })
  function locate(path,folder=false){
    if(!path)return
    setMenu(null)
    run(async()=>{
      const parts=path.split('/')
      if(!folder)parts.pop()
      const parents=parts.map((_,i)=>parts.slice(0,i+1).join('/'))
      const loaded=await Promise.all(parents.filter(p=>!branches.has(p)).map(async path=>{
        const result=await requestWorkspace(desktop,'workspaceList',{path})
        return [path,result.folder.entries]
      }))
      if(loaded.length)setBranches(previous=>new Map([...previous,...loaded]))
      if(folds.project)foldSection('project')
      filter('')
      setTargetFolder(folder?path:parentFolder(path))
      pendingFocus.current=path
    })
  }
  function openMenu(event,entry){
    const rect=event.currentTarget.getBoundingClientRect()
    const click=event.type==='contextmenu'&&event.clientX
    setCreateMenu(false)
    setTargetFolder(entry.kind==='folder'?entry.path:parentFolder(entry.path))
    setMenu({entry,x:click?event.clientX:rect.right,y:click?event.clientY:rect.bottom})
  }
  useLayoutEffect(()=>{
    if(!menu&&!createMenu)return
    const box=popup.current
    if(menu&&box){
      box.style.left=Math.max(6,Math.min(menu.x,innerWidth-box.offsetWidth-8))+'px'
      box.style.top=Math.max(6,Math.min(menu.y,innerHeight-box.offsetHeight-8))+'px'
      box.querySelector('button:not(:disabled)')?.focus({preventScroll:true})
    }
    function dismiss(e){
      if(e.type==='keydown'&&e.key!=='Escape')return
      if(e.type==='pointerdown'&&e.target.closest('.tree-popup'))return
      if(e.type==='pointerdown'&&e.target.closest('.tree-create')&&createMenu)return
      if(e.type==='keydown'){e.preventDefault();e.stopPropagation()}
      setMenu(null)
      setCreateMenu(false)
    }
    const panel=browser.current
    window.addEventListener('resize',dismiss)
    document.addEventListener('keydown',dismiss,true)
    document.addEventListener('pointerdown',dismiss,true)
    panel?.addEventListener('scroll',dismiss)
    return ()=>{
      window.removeEventListener('resize',dismiss)
      document.removeEventListener('keydown',dismiss,true)
      document.removeEventListener('pointerdown',dismiss,true)
      panel?.removeEventListener('scroll',dismiss)
    }
  },[menu,createMenu])

  useEffect(() => {
    if (!folder || !searching) return
    let cancelled = false
    const timer = setTimeout(() => {
      requestWorkspace(desktop, 'workspaceSearch', { query }).then(({ matches }) => {
        if (!cancelled) setResults(matches)
      }).catch(error => {
        if (!cancelled) {
          setResults([])
          setNotice(error.message)
        }
      })
    }, 220)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [desktop, folder, query, searching])

  const watchedPaths = JSON.stringify([...branches.keys()].sort())

  useEffect(() => {
    if (!folder) return
    function receiveChanges({ detail }) {
      if (detail.action !== 'workspaceChanged' || detail.root !== folder.root) return
      const top = detail.changes.find(change => change.path === '.')
      if (top) setListing({ base: folder, value: top.folder ?? { ...folder, entries: [] } })
      setBranches(previous => {
        let next = previous
        for (const change of detail.changes) {
          if (!next.has(change.path)) continue
          if (next === previous) next = new Map(previous)
          if (change.folder) next.set(change.path, change.folder.entries)
          else {
            for (const path of next.keys()) {
              if (under(path, change.path)) next.delete(path)
            }
          }
        }
        return next
      })
    }
    window.addEventListener('canvas-result', receiveChanges)
    try {
      desktop.postMessage(JSON.stringify({ action: 'workspaceWatch', root: folder.root, paths: JSON.parse(watchedPaths) }))
    } catch {
      // The manual refresh control remains available if the desktop bridge disconnects.
    }
    return () => window.removeEventListener('canvas-result', receiveChanges)
  }, [desktop, folder, watchedPaths])

  useEffect(() => {
    function receiveDrop({ detail }) {
      if (detail.action !== 'fileDrop' || !treeHost) return
      const hit = document.elementFromPoint(detail.x, detail.y)
      if (!hit || !treeHost.contains(hit)) return
      if (!currentFolder || treeBusy) {
        setNotice(currentFolder ? loc('请完成当前操作后再拖入文件。','Finish the current action before dragging files here.') : loc('请先新建或打开项目。','Create or open a project first.'))
        return
      }
      const path = hit.closest('[data-drop-folder]')?.dataset.dropFolder ?? '.'
      run(async () => {
        const result = await requestWorkspace(desktop, 'workspaceImport', { root: currentFolder.root, path, uris: detail.uris })
        applyListing(result.folder)
        setTargetFolder(path)
        const summary = (uiLanguage()==='en'?`Copied ${result.imported} items`:`已复制 ${result.imported} 项`)
        setNotice(result.skipped.length ? (uiLanguage()==='en'?`${summary}, skipped ${result.skipped.length}. ${result.skipped.join(', ')}`:`${summary}，跳过 ${result.skipped.length} 项。 ${result.skipped.join('、')}`) : summary)
      })
    }
    window.addEventListener('canvas-result', receiveDrop)
    return () => window.removeEventListener('canvas-result', receiveDrop)
  })

  function updateUi(change) {
    if (!root) return
    const next = { ...store, [root]: change(ui) }
    setStore(next)
    writeStore(desktop, next)
  }

  function applyListing(updated) {
    if (!updated) return
    if (updated.path === '.') setListing({ base: folder, value: updated })
    else setBranches(previous => new Map(previous).set(updated.path, updated.entries))
  }

  function rebaseBranches(from, to) {
    setBranches(previous => {
      const next = new Map()
      for (const [path, entries] of previous) {
        next.set(movedPath(path, from, to), entries.map(entry => {
          const path = movedPath(entry.path, from, to)
          return path === entry.path ? entry : { ...entry, path, name: leaf(path) }
        }))
      }
      return next
    })
  }

  function forgetBranches(path) {
    setBranches(previous => {
      const next = new Map()
      for (const [key, entries] of previous) {
        if (under(key, path)) continue
        next.set(key, entries.filter(entry => !under(entry.path, path)))
      }
      return next
    })
  }

  function rebaseUi(from, to) {
    updateUi(current => ({
      pinned: current.pinned.map(entry => under(entry.path, from)
        ? { ...entry, path: movedPath(entry.path, from, to), name: leaf(movedPath(entry.path, from, to)) } : entry),
      recent: current.recent.map(entry => under(entry.path, from)
        ? { ...entry, path: movedPath(entry.path, from, to), name: leaf(movedPath(entry.path, from, to)) } : entry),
    }))
  }

  function forgetUi(path) {
    updateUi(current => ({
      pinned: current.pinned.filter(entry => !under(entry.path, path)),
      recent: current.recent.filter(entry => !under(entry.path, path)),
    }))
  }

  function refreshTree() {
    run(async () => {
      const result = await requestWorkspace(desktop, 'workspaceList', { path: '.' })
      setListing({ base: folder, value: result.folder })
      const next=await Promise.all([...branches.keys()].map(async path=>{
        const data=await requestWorkspace(desktop,'workspaceList',{path}).catch(()=>null)
        return data?[path,data.folder.entries]:null
      }))
      setBranches(new Map(next.filter(Boolean)))
      if(!next.some(item=>item?.[0]===targetFolder))setTargetFolder('.')
    })
  }

  function toggleFolder(path,keyboard=false) {
    if (branches.has(path)) {
      setBranches(previous => {
        const next = new Map(previous)
        next.delete(path)
        return next
      })
      return
    }
    run(async () => {
      const result = await requestWorkspace(desktop, 'workspaceList', { path })
      setBranches(previous => new Map(previous).set(path, result.folder.entries))
      if(keyboard)pendingFocus.current=path
    })
  }

  function openEntry(entry, beside = false) {
    setMenu(null)
    setCreateMenu(false)
    if (entry.kind === 'folder') {
      if(searching){locate(entry.path,true);return}
      setTargetFolder(entry.path)
      toggleFolder(entry.path)
      return
    }
    if (revealInFinder(entry)) {
      requestWorkspace(desktop,'workspaceRevealFile',{root,path:entry.path}).catch(error => setNotice(error.message))
      return
    }
    setTargetFolder(parentFolder(entry.path))
    updateUi(current => ({ ...current, recent: [entry, ...current.recent.filter(item => item.path !== entry.path)].slice(0, recentLimit) }))
    if (beside && onOpenBeside) onOpenBeside(entry)
    else onOpen(entry)
  }

  function togglePin(entry) {
    setMenu(null)
    updateUi(current => ({
      ...current,
      pinned: pinned.has(entry.path)
        ? current.pinned.filter(item => item.path !== entry.path)
        : [...current.pinned, { path: entry.path, name: entry.name, kind: entry.kind }],
    }))
  }

  function startEdit(type, path, name = '', suffix = '') {
    setMenu(null)
    setCreateMenu(false)
    setMoving(null)
    setRemoving(null)
    setTreeEdit(type==='board'||type==='circuit'?chooseDiagram(type,{type:'logic',path}):{type,path,name,suffix})
    setNotice('')
  }

  function saveTreeEdit(event) {
    event.preventDefault()
    const name = treeEdit.type==='logic'?diagramTitle(treeEdit.name):treeEdit.name.trim()
    if (!name || treeBusy) return
    const creatingMarkdown = treeEdit.type === 'markdown'
    const creatingCanvas = treeEdit.type === 'logic'
    const creating = treeEdit.type !== 'rename'
    run(async () => {
      const hasSuffix = creatingMarkdown ? name.toLowerCase().endsWith('.md') : name.endsWith(treeEdit.suffix)
      const filename = creatingCanvas ? name + treeEdit.suffix :
        hasSuffix ? name : name + treeEdit.suffix
      const action = creatingMarkdown ? 'workspaceCreateMarkdown' : creatingCanvas ? 'workspaceCreateCanvas' :
        creating ? 'workspaceMkdir' : 'workspaceRename'
      const result = await requestWorkspace(desktop, action, {
        path: treeEdit.path, name: filename,
        ...(creatingCanvas ? {root,...diagramPayload(treeEdit)} : {}),
      })
      const { folder: updated, oldPath, newPath, oldAbsolute, newAbsolute } = result
      if (!creating) {
        rebaseBranches(oldPath, newPath)
        rebaseUi(oldPath, newPath)
        setTargetFolder(previous => movedPath(previous, oldPath, newPath))
        onPathsChanged({ type: 'rename', oldPath, newPath, oldAbsolute, newAbsolute })
      }
      applyListing(updated)
      setTreeEdit(null)
      if (creatingCanvas) {
        setNotice(treeEdit.mode==='board'?loc('白板已创建','Whiteboard created'):loc('电路图已创建','Circuit created'))
        openEntry({kind:'canvas',path:newPath,name:leaf(newPath)})
        return
      }
      setNotice(creatingMarkdown ? loc('Markdown 文件已创建','Markdown file created') : creating ? loc('文件夹与每周日历已创建','Folder and weekly calendar created') : loc('已重命名','Renamed'))
    })
  }

  function startMove(entry) {
    setMenu(null)
    setTreeEdit(null)
    setRemoving(null)
    setMoving({ path: entry.path, name: entry.name, folder:entry.kind==='folder', destination: parentFolder(entry.path) })
    if (folders) return
    requestWorkspace(desktop, 'workspaceFolders').then(({ folders: found }) => setFolders(found)).catch(error => setNotice(error.message))
  }

  function confirmMove(event) {
    event.preventDefault()
    if (!moving || treeBusy) return
    run(async () => {
      const result = await requestWorkspace(desktop, 'workspaceMove', { path: moving.path, destination: moving.destination })
      rebaseBranches(result.oldPath, result.newPath)
      rebaseUi(result.oldPath, result.newPath)
      setTargetFolder(previous => movedPath(previous, result.oldPath, result.newPath))
      applyListing(result.source)
      applyListing(result.destination)
      onPathsChanged(result)
      setMoving(null)
      setNotice((uiLanguage()==='en'?`Moved to ${folderLabel(moving.destination)}`:`已移动到 ${folderLabel(moving.destination)}`))
    })
  }

  function confirmRemove() {
    if (!removing || treeBusy) return
    run(async () => {
      const result = await requestWorkspace(desktop, 'workspaceDelete', { path: removing.path })
      forgetBranches(removing.path)
      forgetUi(removing.path)
      setTargetFolder(previous => under(previous, removing.path) ? parentFolder(removing.path) : previous)
      applyListing(result.folder)
      onPathsChanged({ type: 'delete', oldPath: result.oldPath, oldAbsolute: result.oldAbsolute })
      setRemoving(null)
      setNotice((uiLanguage()==='en'?`Deleted “${removing.name}”`:`已删除「${removing.name}」`))
    })
  }

  const menuTitle=titleWithKey(loc('更多操作','More actions'),'treeMenu')
  function renderRow(entry, options = {}) {
    const directory = entry.kind === 'folder'
    const { displayName, extension } = splitName(entry.name, directory)
    const logic = entry.kind==='canvas' && extension.toLowerCase()==='logic.canvas'
    const current = selected===entry.path
    const open = options.flat ? false : directory && branches.has(entry.path)
    return <div className={`tree-item${current ? ' current' : ''}${directory && targetFolder === entry.path ? ' target' : ''}${menu?.entry.path === entry.path ? ' menu-open' : ''}`}>
      <button type="button" className="tree-row" title={revealInFinder(entry) ? loc('在 Finder 中显示 · ','Show in Finder · ')+entry.path : entry.path} aria-label={entry.name} data-entry={entry.path}
        data-drop-folder={directory ? entry.path : undefined}
        aria-current={current ? 'true' : undefined} aria-expanded={directory && !options.flat ? open : undefined}
        disabled={directory ? treeBusy : openBlocked} onClick={event => openEntry(entry, event.shiftKey && splitSupported(entry))}
        onContextMenu={event => {
          event.preventDefault()
          if (treeBusy) return
          openMenu(event,entry)
        }}
        onKeyDown={event => {
          if(moveAmong(event,browser.current,'.tree-row')||treeBusy)return
          if(!options.flat&&['ArrowLeft','ArrowRight'].includes(event.key)){
            event.preventDefault()
            event.stopPropagation()
            const left=event.key==='ArrowLeft'
            if(directory&&left===open){
              setTargetFolder(entry.path)
              toggleFolder(entry.path,true)
            }else if(left)rowFor(parentFolder(entry.path))?.focus()
            else if(open)event.currentTarget.closest('li')?.querySelector(':scope > ul > li > .tree-item > .tree-row')?.focus()
            return
          }
          if(event.key==='ContextMenu'||(event.shiftKey&&event.key==='F10')){
            event.preventDefault()
            openMenu(event,entry)
          }
          if (event.key === 'F2') {
            event.preventDefault()
            startEdit('rename', entry.path, displayName, extension ? `.${extension}` : '')
          }
        }}>
        {!options.flat && <span className={`tree-disclosure ${directory ? 'is-folder' : ''} ${open ? 'expanded' : ''}`} aria-hidden="true">
          {directory && <Icon name="chevronRight" size={11} />}
        </span>}
        <span className="tree-item-icon" aria-hidden="true">{logic?<Icon name="routeAuto" size={17}/>:<FileIcon kind={entry.kind} name={entry.name} open={open}/>}</span>
        <span className="tree-name">{displayName}</span>
        {options.hint ? <span className="tree-hint">{options.hint}</span> : extension &&
          <span className={`tree-type type-${entry.kind}`} aria-hidden="true">{logic?loc('逻辑图','Diagram'):extension}</span>}
      </button>
      <button type="button" className="tree-more" aria-label={(uiLanguage()==='en'?`Actions for ${entry.name}`:`${entry.name} 的操作`)} title={menuTitle} disabled={treeBusy}
        aria-haspopup="menu" aria-expanded={menu?.entry.path===entry.path}
        onClick={e=>openMenu(e,entry)}><Icon name="more" size={16} /></button>
    </div>
  }

  function renderMenu(entry) {
    const directory = entry.kind === 'folder'
    const base = directory ? entry.path : parentFolder(entry.path)
    const {displayName,extension}=splitName(entry.name,directory)
    function item(icon,label,action,danger=false){
      return <button type="button" role="menuitem" className={danger?'danger':undefined} disabled={treeBusy}
        onClick={()=>{setMenu(null);action()}}><Icon name={icon} size={15}/>{label}</button>
    }
    return <div className="tree-entry-menu tree-popup" role="menu" ref={popup}
      onKeyDown={event=>{
        if(['ArrowUp','ArrowDown','Home','End'].includes(event.key)){
          const buttons=Array.from(event.currentTarget.querySelectorAll('button:not(:disabled)'))
          const i=buttons.indexOf(event.target)
          const last=buttons.length-1
          const at={ArrowUp:i<=0?last:i-1,ArrowDown:i===last?0:i+1,Home:0,End:last}[event.key]
          event.preventDefault()
          event.stopPropagation()
          buttons[at]?.focus()
        }
      }}>
      <strong title={entry.path}>{entry.name}</strong>
      {item('locate',loc('在文件树中定位','Show in file tree'),()=>locate(entry.path,directory))}
      {onOpenBeside&&splitSupported(entry)&&item('panel',loc('在右侧打开','Open on the right'),()=>openEntry(entry,true))}
      {!directory&&item('star',pinned.has(entry.path)?loc('取消收藏','Unpin'):loc('收藏到顶部','Pin to top'),()=>togglePin(entry))}
      {revealInFinder(entry)&&item('folder',loc('在 Finder 中显示','Show in Finder'),()=>openEntry(entry))}
      {!directory&&!revealInFinder(entry)&&onRenderMarkdown&&<>
        <hr/>
        {item('note',loc('渲染为 Markdown','Preview as Markdown'),()=>onRenderMarkdown(entry,'render'))}
        {item('pen',loc('编辑为 Markdown','Edit as Markdown'),()=>onRenderMarkdown(entry,'edit'))}
      </>}
      <hr/>
      {directory&&item('addFolder',loc('新建子文件夹','New subfolder'),()=>startEdit('create',entry.path))}
      {item('addNote',loc('新建 Markdown 文件','New Markdown file'),()=>startEdit('markdown',base,'','.md'))}
      {item('logicGate',loc('新建电路图','New circuit'),()=>startEdit('circuit',base))}
      {item('board',loc('新建白板','New whiteboard'),()=>startEdit('board',base))}
      <hr/>
      {item('pen',titleWithKey(loc('重命名','Rename'),'rename'),()=>startEdit('rename',entry.path,displayName,extension?'.'+extension:''))}
      {item('open',loc('移动到…','Move to…'),()=>startMove(entry))}
      {item('trash',loc('删除…','Delete…'),()=>{
        setMoving(null)
        setTreeEdit(null)
        setRemoving({path:entry.path,name:entry.name,folder:directory})
      },true)}
    </div>
  }

  function renderTree(entries) {
    return <ul className="project-tree-list">{entries.map(entry => {
      const directory = entry.kind === 'folder'
      const open = directory && branches.has(entry.path)
      return <li key={entry.path}>
        {renderRow(entry)}
        {open && (branches.get(entry.path).length ? renderTree(branches.get(entry.path)) : <p className="tree-empty">{loc('空文件夹','Empty folder')}</p>)}
      </li>
    })}</ul>
  }

  function renderFlat(entries, emptyText) {
    if (!entries.length) return <p className="tree-empty">{emptyText}</p>
    return <ul className="project-tree-list flat">{entries.map(entry => <li key={entry.path}>
      {renderRow(entry, { flat: true, hint: entry.path.includes('/') ? parentFolder(entry.path) : '' })}
    </li>)}</ul>
  }

  if (!treeHost) return null
  return createPortal(<div className="project-tree-content">
    <NavSearch label={loc("搜索项目文件",'Search project files')} inputRef={search} value={query} change={filter} disabled={!currentFolder}
      enter={()=>{if(results?.length && !(results[0].kind==='folder' ? treeBusy : openBlocked))openEntry(results[0])}}/>
    <div className="tree-prompts">
    {treeEdit && <form className="tree-edit" onSubmit={saveTreeEdit} onKeyDown={event => {
      if (event.key === 'Escape') { event.stopPropagation(); setTreeEdit(null) }
    }}>
      <label>{treeEdit.type === 'rename' ? loc('重命名','Rename') :
        `${{ markdown: loc('新建 Markdown 文件','New Markdown file'), logic: treeEdit.mode==='board'?loc('新建白板','New whiteboard'):loc('新建电路图','New circuit') }[treeEdit.type] || loc('新建文件夹','New folder')} · ${folderLabel(treeEdit.path)}`}
        <span className="tree-edit-name">
          <input autoFocus value={treeEdit.name} maxLength={255} disabled={busy}
            onFocus={event => event.currentTarget.select()}
            onChange={event => setTreeEdit({ ...treeEdit, name: event.target.value, customName: !!event.target.value.trim() })} />
          {treeEdit.suffix && <span>{treeEdit.suffix}</span>}
        </span>
      </label>
      {treeEdit.type==='logic'&&<LogicChoices picker={treeEdit} change={setTreeEdit} busy={busy}/>}
      <div>
        <button type="button" disabled={busy} onClick={() => setTreeEdit(null)}>{loc('取消','Cancel')}</button>
        <button type="submit" className="primary" disabled={treeBusy || !(treeEdit.type==='logic'?diagramTitle(treeEdit.name):treeEdit.name.trim())}>{loc('确定','OK')}</button>
      </div>
    </form>}

    {moving && <form className="tree-edit" onSubmit={confirmMove}>
          <label>{loc('移动「','Move “')}{moving.name}{loc('」到','” to')}
            <select value={moving.destination} disabled={busy || !folders}
              onChange={event => setMoving({ ...moving, destination: event.target.value })}>
              {(folders ?? [parentFolder(moving.path)]).filter(path => !under(path, moving.path) || !moving.folder)
                .map(path => <option key={path} value={path}>{folderLabel(path)}</option>)}
            </select>
          </label>
          <div>
            <button type="button" onClick={() => setMoving(null)}>{loc('取消','Cancel')}</button>
            <button type="submit" className="primary" disabled={treeBusy || !folders}>{loc('移动','Move')}</button>
          </div>
        </form>}
    {removing && <div className="tree-edit tree-confirm">
          <p>{loc('确定删除「','Delete “')}{removing.name}{loc('」？','”? ')}{removing.folder ? loc('文件夹里的内容会一起删除。','This will also delete everything in the folder.') : ''}</p>
          <div>
            <button type="button" onClick={() => setRemoving(null)}>{loc('取消','Cancel')}</button>
            <button type="button" className="danger" disabled={treeBusy} onClick={confirmRemove}>{loc('删除','Delete')}</button>
          </div>
        </div>}
    {notice&&<p className="tree-empty" role="status">{notice}<button aria-label={loc("关闭提示",'Dismiss')} onClick={()=>setNotice('')}><Icon name="close" size={12}/></button></p>}
    </div>
    <div className="files-scroll" ref={browser} onContextMenu={event=>{
      if(event.defaultPrevented||event.target.closest('button, form, input, select')||!currentFolder||treeBusy)return
      event.preventDefault()
      setTargetFolder('.')
      setCreateMenu(true)
    }}>
    {!currentFolder ? <div className="tree-welcome">
      <p>{loc('打开一个项目文件夹，这里会显示其中的白板和文档。','Open a project folder to see its whiteboards and documents.')}</p>
      <button type="button" className="primary" disabled={treeBusy} onClick={onOpenProject}>{loc('选择项目文件夹','Choose project folder')}</button>
    </div> : searching ? <section className="tree-section">
      <h3>{loc('搜索结果','Results')}{results ? (uiLanguage()==='en'?` · ${results.length} items`:` · ${results.length} 项`) : ''}</h3>
      {results ? renderFlat(results, loc('没有匹配的文件','No matching files')) : <p className="tree-empty">{loc('正在搜索…','Searching…')}</p>}
    </section> : <>
      {ui.pinned.length>0&&<TreeSection name="pinned" label={loc("收藏",'Pinned')} count={ui.pinned.length} icon="star"
        folded={folds.pinned} toggle={foldSection}>{renderFlat(ui.pinned,'')}</TreeSection>}
      {ui.recent.length>0&&<TreeSection name="recent" label={loc("最近打开",'Recent')} count={ui.recent.length} icon="clock"
        folded={folds.recent} toggle={foldSection}
        action={<button type="button" className="tree-section-action" onClick={()=>updateUi(prev=>({...prev,recent:[]}))}>{loc('清空','Clear')}</button>}>
        {renderFlat(ui.recent,'')}
      </TreeSection>}
      <TreeSection name="project" label={loc("项目文件",'Project files')} count={currentFolder.entries.length}
        folded={folds.project} toggle={foldSection}>
        {currentFolder.entries.length?renderTree(currentFolder.entries):<p className="tree-empty">{loc('项目文件夹为空，可以拖入 .md 文件。','This folder is empty. Drag .md files here.')}</p>}
      </TreeSection>
    </>}
    {onRestoreDraft&&<button type="button" className="tree-section-action" disabled={treeBusy} onClick={onRestoreDraft}>{loc('返回本地草稿','Back to local draft')}</button>}
    </div>
      <footer className="tree-toolbar" role="group" aria-label={loc("项目文件工具",'Project file tools')}>
        <div className="tree-create">
          <button type="button" className="tree-create-button" aria-label={loc("新建",'New')} title={loc('新建到','Create in ')+folderLabel(targetFolder)} aria-haspopup="menu" aria-expanded={createMenu}
            disabled={!currentFolder || treeBusy} onClick={() => setCreateMenu(open => !open)}>
            <Icon name="plus" size={15} />{loc('新建','New')}<Icon name="chevronDown" size={13} />
          </button>
          {createMenu && <div className="tree-entry-menu tree-create-menu" role="menu">
            <strong title={folderLabel(targetFolder)}>{targetFolder==='.'?loc('项目根目录','Project root'):leaf(targetFolder)}</strong>
            <button type="button" disabled={treeBusy} onClick={() => startEdit('create', targetFolder)}><FileIcon kind="folder" size={16}/>{loc('文件夹','Folder')}</button>
            <button type="button" disabled={treeBusy} onClick={() => startEdit('markdown', targetFolder, '', '.md')}><FileIcon kind="markdown" size={16}/>{loc('Markdown 文件','Markdown file')}</button>
            <button type="button" disabled={treeBusy} onClick={()=>startEdit('circuit',targetFolder)}><Icon name="logicGate" size={16}/>{loc('电路图','Circuit')}</button>
            <button type="button" disabled={treeBusy} onClick={()=>startEdit('board',targetFolder)}><Icon name="board" size={16}/>{loc('白板','Whiteboard')}</button>
            {window.canvasInitial?.photoInbox&&<button type="button" disabled={treeBusy} onClick={()=>{setCreateMenu(false);showPhotos(true)}}>
              <Icon name="picture" size={16}/>{loc('手机收件箱','Phone inbox')}
            </button>}
            <button type="button" disabled={visible || treeBusy} onClick={() => { setCreateMenu(false); onNewBoard() }}><Icon name="board" size={16}/>{loc('在其他位置新建白板…','New whiteboard elsewhere…')}</button>
          </div>}
        </div>
        <button type="button" className="tree-icon" title={loc("定位当前文件",'Locate current file')} aria-label={loc("定位当前文件",'Locate current file')}
          disabled={!selected||treeBusy} onClick={()=>locate(selected)}><Icon name="locate" size={16}/></button>
        <button type="button" className="tree-icon" title={loc("刷新文件树",'Refresh files')}  aria-label={loc("刷新文件树",'Refresh files')}
          disabled={!currentFolder || treeBusy} onClick={refreshTree}><Icon name="refresh" size={15} /></button>
        <button type="button" className="tree-icon" title={loc("折叠所有文件夹",'Collapse all folders')} aria-label={loc("折叠所有文件夹",'Collapse all folders')}
          disabled={!branches.size || treeBusy} onClick={() => { setBranches(new Map()); setTargetFolder('.'); setMenu(null) }}><Icon name="collapseAll" size={15} /></button>
        <button type="button" className="tree-icon" title={loc("打开其他项目文件夹",'Open another project folder')} aria-label={loc("打开项目文件夹",'Open project folder')}
          disabled={treeBusy} onClick={onOpenProject}><Icon name="open" size={15} /></button>
      </footer>
    {receivingUntil>0 && !photos && <button type="button" className="inbox-indicator" onClick={()=>showPhotos(true)}>{loc('正在接收手机照片 · 管理','Receiving photos · Manage')}</button>}
    {photos && root && createPortal(<PhotoInbox key={root} root={root} desktop={desktop}
      notice={setReceivingUntil} close={()=>showPhotos(false)}/>,document.body)}
    {menu&&createPortal(renderMenu(menu.entry),document.body)}
  </div>,treeHost)
}
