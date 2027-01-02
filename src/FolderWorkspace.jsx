import {t as loc,language as uiLanguage,useLanguage} from './i18n.js'
import {titleWithKey} from './shortcuts'
import {CALL_OUT_MARKER,readCallouts} from './calloutData.js'
import {matchesChange, sourceRange} from './ai/assistant'
import Icon from './Icons'
import {useWritingMenu} from './useWritingMenu'
import {imageAccept} from './imageFiles'
import {useImageInsertion} from './useImageInsertion'
import {createPortal,flushSync} from 'react-dom'
import {SourceIndex} from './HeadingIndex'
import {WriterTools,WritingStatus} from './WriterTools'
import {QuickTable} from './QuickTable'
import {newTable} from './newTable'
import TableExport from "./TableExport"
import FileStrip from './FileStrip'
import { recall, remember, trackSurface, pageWheel } from './readingPosition'
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import ProjectTree from './ProjectTree'
import { DocumentFilePicker } from './MarkdownCard'
import { embeddedCanvas } from './embeddedCanvas'
import {DrawingButton} from './DiagramAI'
import { textCardTitle } from './cardTitles'
import WeeklyCalendar, { weeklyCalendarName } from './WeeklyCalendar'
import { requestWorkspace } from './workspaceBridge'
import {chooseDiagram,diagramPayload,diagramTitle} from './diagramChoices'
import {LogicChoices} from './LogicModePicker'
import { isBilibiliVideo, isYouTubeVideo, webUrl } from './webLinks'
import './FolderWorkspace.css'

const DocumentMarkdown = lazy(() => import('./DocumentMarkdown'))
import {useSettings} from './studioPreferences'
import Versions from './Versions'
const LiveEditor=lazy(()=>import('./LiveEditor'))
const MogeEditor=lazy(()=>import('./MogeEditor'))
const CodeViewer = lazy(() => import('./CodeViewer'))

const isPagedDocument = kind => kind === 'office' || kind === 'pdf'
const leaf = path => path.split('/').at(-1)
const normalize = value => value?.replaceAll('\\', '/')
const movedPath = (path, from, to) => path === from || path.startsWith(`${from}/`) ? `${to}${path.slice(from.length)}` : path
const under = (path, root) => path === root || path.startsWith(`${root}/`)

function SplitCanvasPreview({ path, desktop, openCanvas, doc }) {
  const locale=useLanguage()
  const host = useRef(null)
  const open = useRef(openCanvas)
  useLayoutEffect(() => { open.current = openCanvas }, [openCanvas])
  useEffect(() => {
    const figure = embeddedCanvas(path,
      async path => doc ? {raw:doc} : requestWorkspace(desktop, 'workspaceCanvasPreview', { path }),
      path => open.current(path),
      { openLabel: loc('在左侧编辑白板','Edit whiteboard on the left') },
    )
    host.current.append(figure)
    return () => figure.remove()
  }, [path, desktop, doc, locale])
  return <div className="split-canvas-preview" ref={host}>
    <DrawingButton title={leaf(path).replace(/(?:\.logic)?\.canvas$/i,'')} onOpen={()=>openCanvas(path,true)}/>
  </div>
}

function LogicSource({picker, change, busy}) {
  useLanguage()
  const {source,reference}=picker
  const local=source.slice(0,source.lastIndexOf('/'))==='白板/'+picker.document
  return <>
    <LogicChoices picker={picker} change={change} busy={busy}/>
    {source&&(local?<span>{loc('复用本文档中的原文件','Use the original in this note')}</span>:<label>{loc('插入方式','Insert as')}
      <select aria-label={loc("插入方式",'Insert as')} disabled={busy} value={reference?'link':'copy'}
        onChange={event=>change({...picker,reference:event.target.value==='link'})}>
        <option value="copy">{loc('复制到本文档 · 独立编辑','Copy to this note · Edit separately')}</option>
        <option value="link">{loc('引用原文件 · 同步编辑','Link to original · Edit together')}</option>
      </select>
    </label>)}
  </>
}

export default function FolderWorkspace({
  ref, desktop, visible, folder, treeHost, currentFile, navigationBusy, canvasWriting, calendarBoard, calendarDrafts, onOpenCalendarTask,
  onClose, onShowDocument, onOpenCanvas, onDirtyChange, onNewBoard, onOpenProject, onPathRenamed, onPathRemoved,
  onRestoreDraft, openLink, routeRight, split = false, onOpenBeside, onSelectEntry, onSiblingPathChange, siblingDirty,
  outlineHost,toggleOutline,showFiles,onActivePath,rightPath,
}) {
  useLanguage()
  const prefs=useSettings()
  const [versions,showVersions]=useState(false)
  const selectedCell=useRef(null)
  const [tabs,setTabs]=useState([])
  function closeTab(entry) {
    const rest=tabs.filter(t=>t.path!==entry.path)
    setTabs(rest)
    if (active?.path!==entry.path) return
    if (rest.length) open(rest[Math.min(rest.length-1,tabs.indexOf(entry))])
    else {setActive(null);onClose()}
  }
  const [active, setActive] = useState(null)
  const [draft, setDraft] = useState('')
  const [richMode,setRich]=useState(false)
  const [liveFor,setLiveFor]=useState(null)
  const [sourceMode, setSourceMode] = useState(false)
  const [immersive,setImmersive]=useState(false)
  useLayoutEffect(()=>{onActivePath?.(visible?active?.path:null)},[active?.path,visible,onActivePath])
  const [focusMode, setFocusMode] = useState(false)
  const [typewriter, setTypewriter] = useState(false)
  const [editorReset, setEditorReset] = useState(0)
  const [busy, setBusy] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState(false)
  const [closePending, setClosePending] = useState(false)
  const closeResult = useRef(null)
  const pendingNavigation = useRef(null)
  // A native text change can precede the React commit by one event loop turn.
  // A click or window close during that turn still has to wait for this edit.
  const latestEdit = useRef(null)
  useLayoutEffect(()=>{
    if(latestEdit.current===draft)latestEdit.current=null
  },[draft])
  const saveInFlight = useRef(false)
  const [notice, setNotice] = useState('')
  const [canvasPicker, setCanvasPicker] = useState(null)
  const [webPicker, setWebPicker] = useState(null)
  const [docPicker, setDocPicker] = useState(false)
  const markdownEditor = useRef(null)
  const pendingMark = useRef(null)
  const pane = useRef(null)
  const dirty = active?.kind === 'markdown' && Boolean(active.revision) && draft !== active.text
  const isCalendar = active?.kind === 'markdown' && active.name === weeklyCalendarName
  const saveButton = useRef(null)
  const [calendarIndex, setCalendarIndex] = useState(null)
  const projectRoot = folder?.root
  const fileKey = active && projectRoot + '/' + active.path
  const [percent,setPercent]=useState(100)
  const zoomable=active?.kind==='pdf'||(active?.kind==='markdown'&&(!isCalendar||sourceMode))
  const writing=active?.kind==='markdown' && !!active.revision && !isCalendar
  // Keep the metadata in Live / Source, never through a rich-text serializer.
  const annotations=useMemo(()=>writing&&draft.includes(CALL_OUT_MARKER)?readCallouts(draft):null,[writing,draft])
  const annotated=!!annotations?.items.length
  // Use the same Markdown parser and fence handling in Source, including
  // visits from Enhanced and Classic. Returning restores the chosen view.
  const rich=richMode&&!annotated&&!sourceMode
  const continuous=writing&&!rich&&(sourceMode||prefs.instant||annotated||liveFor===fileKey)
  const NativeEditor=continuous?LiveEditor:MogeEditor
  const pictures=useImageInsertion({desktop,root:projectRoot,path:writing?active.path:null,pane,
    editor:markdownEditor,sourceMode:sourceMode&&!continuous,change:editMarkdown,busy})
  const pendingImage=pictures.pending
  const zen=writing&&immersive
  function writingKeys(event){
    if(!writing||event.altKey||event.isComposing||event.nativeEvent?.isComposing||
      event.target.closest?.('dialog,.ic-board')||document.querySelector('dialog[open],.modal-cover'))return false
    const command=event.metaKey||event.ctrlKey
    let toggle
    if(command&&event.shiftKey&&event.code==='KeyI'){
      event.preventDefault()
      event.stopPropagation()
      if(!event.repeat)pictures.pick()
      return true
    }
    if((zen&&event.key==='Escape')||(command&&event.shiftKey&&event.code==='KeyF'))toggle=setImmersive
    else if(command&&event.key==='/'&&!busy&&!pendingImage)toggle=setSourceMode
    else if(command&&event.shiftKey&&event.code==='Digit1')toggle=()=>{
      setImmersive(false)
      if(!zen||!outlineHost)toggleOutline()
    }
    else if(!sourceMode&&!command&&event.key==='F8')toggle=setFocusMode
    else if(!sourceMode&&!command&&event.key==='F9')toggle=setTypewriter
    if(!toggle)return false
    event.preventDefault()
    event.stopPropagation()
    if(!event.repeat)toggle(v=>!v)
    return true
  }
  const anchor=useRef(null)
  function resizeDocument(value){
    const next=Math.min(300,Math.max(50,value))
    if(next===percent) return
    const el=pane.current?.querySelector('.pdf-paper,.markdown-source,.markdown-workspace')
    if(el) {
      const md=el.querySelector('.markdown-editor-layout')
      const box=el.getBoundingClientRect()
      const block=md && [...md.querySelectorAll('.ProseMirror[data-md-editor] > *, .moge-section')].find(n=>n.getBoundingClientRect().bottom>box.top+20)
      anchor.current={el,block,top:block?.getBoundingClientRect().top,
        y:(el.scrollTop+el.clientHeight/2)/el.scrollHeight,
        x:(el.scrollLeft+el.clientWidth/2)/el.scrollWidth}
    }
    setPercent(next)
    remember(fileKey,{documentZoom:next})
  }
  useLayoutEffect(()=>{
    if(!anchor.current) return
    const {el,block,top,x,y}=anchor.current
    anchor.current=null
    if(!el.isConnected) return
    el.scrollTop=block?.isConnected?el.scrollTop+block.getBoundingClientRect().top-top:y*el.scrollHeight-el.clientHeight/2
    el.scrollLeft=x*el.scrollWidth-el.clientWidth/2
  },[percent])
  useEffect(()=>{
    const el=pane.current
    if(!visible||!zoomable||!el) return
    function keys(e){
      if(e.altKey||e.isComposing||e.target.closest?.('.ic-board,dialog')) return
      const target=el.closest('.workspace-files')?.dataset.target
      if((target==='right')!==split || document.querySelector('dialog[open],.modal-cover')) return
      // File-tree clicks and leaving a paragraph can leave focus on the window.
      if(!e.target.closest?.('.folder-document,input,textarea,select,[contenteditable],.ai-panel')&&writingKeys(e))return
      if(!(e.metaKey||e.ctrlKey))return
      const delta=({'=':10,'+':10,'-':-10,'0':0})[e.key]
      if(delta===undefined) return
      e.preventDefault()
      e.stopPropagation()
      resizeDocument(delta?percent+delta:100)
    }
    function zoomWheel(e){
      if(!(e.metaKey||e.ctrlKey)||!e.deltaY||e.target.closest('.ic-board,dialog')) return
      e.preventDefault()
      e.stopPropagation()
      resizeDocument(percent-Math.sign(e.deltaY)*10)
    }
    window.addEventListener('keydown',keys,true)
    el.addEventListener('wheel',zoomWheel,{passive:false,capture:true})
    return ()=>{
      window.removeEventListener('keydown',keys,true)
      el.removeEventListener('wheel',zoomWheel,true)
    }
  })
  // Restore the source position only on mount or file switch, never on a keystroke.
  const sourceSurface = useCallback(el => trackSurface(el,fileKey,'source'),[fileKey])
  const wheel = useRef({})
  useEffect(() => { wheel.current = {} },[fileKey])
  useEffect(() => {
    if (visible && active?.kind === 'markdown') remember(fileKey,{sourceMode})
  },[visible,fileKey,active?.kind,sourceMode])
  useEffect(() => {
    const el = pane.current
    if (!visible || !el || active?.kind !== 'pdf' || !active.pages) return
    function turn(event) {
      const paper=event.target.closest('.pdf-paper')
      if(paper && paper.scrollHeight>paper.clientHeight+1 &&
        (event.deltaY>0?paper.scrollTop+paper.clientHeight<paper.scrollHeight-1:paper.scrollTop>1)) {
        wheel.current={direction:Math.sign(event.deltaY),last:performance.now(),fired:true,total:0}
        return
      }
      if (event.target.closest('.pdf-paper,.office-pages')) pageWheel(wheel.current,event,active.page,active.pages,busy,next => open(active,next))
    }
    el.addEventListener('wheel',turn,{passive:false})
    return () => el.removeEventListener('wheel',turn)
  })

  useEffect(() => {
    if (!visible || !isCalendar || !projectRoot) return
    let active = true
    let version = 0
    function refresh() {
      const request = ++version
      requestWorkspace(desktop, 'workspaceCalendarBoards', { root: projectRoot }).then(({ boards }) => {
        if (active && request === version && Array.isArray(boards)) setCalendarIndex({ root: projectRoot, boards })
      }).catch(() => {})
    }
    function receive({ detail }) {
      if (detail.action === 'workspaceChanged' && detail.root === projectRoot) refresh()
    }
    refresh()
    window.addEventListener('focus', refresh)
    window.addEventListener('canvas-result', receive)
    return () => {
      active = false
      window.removeEventListener('focus', refresh)
      window.removeEventListener('canvas-result', receive)
    }
  }, [desktop, visible, isCalendar, projectRoot])

  function calendarTasks() {
    const prefix = projectRoot ? `${projectRoot.replaceAll('\\', '/').replace(/\/$/, '')}/` : ''
    const boards = new Map((calendarIndex?.root === projectRoot ? calendarIndex?.boards ?? [] : [])
      .map(board => [board.absolute, board]))
    for (const saved of [...calendarDrafts, { doc: calendarBoard, file: currentFile }]) {
      const absolute = saved.file?.path ?? null
      const normalized = absolute?.replaceAll('\\', '/')
      const path = prefix && normalized?.startsWith(prefix) ? normalized.slice(prefix.length) : null
      if (path || saved.doc === calendarBoard) boards.set(absolute, { absolute, path, nodes: saved.doc.nodes })
    }
    return [...boards.values()].flatMap(board => board.nodes.flatMap(node => {
      const task = node.moyuTask
      const match = typeof task?.completedAt === 'string' && /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(?::\d{2}(?:\.\d+)?)?$/.exec(task.completedAt)
      if (node.type !== 'text' || !match) return []
      const title = textCardTitle(node, loc('未命名任务','Untitled task'))
      return [{ date: match[1], time: match[2], title, nodeId: node.id, path: board.path, absolute: board.absolute }]
    }))
  }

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

  function open(entry, page, refresh = false) {
    setImmersive(false)
    const key = projectRoot + '/' + entry.path
    page ??= recall(key).page ?? 1
    setCanvasPicker(null)
    setWebPicker(null)
    setDocPicker(false)
    if (entry.kind === 'file') {
      setNotice((uiLanguage()==='en'?`You can manage “${entry.name}” in this project. No preview is available.`:`「${entry.name}」可以在项目中管理。当前没有内置预览。`))
      return
    }
    if (onSelectEntry?.(entry) === false) return
    if (split || entry.kind!=='canvas') setTabs(list=>list.some(t=>t.path===entry.path)?list:
      [...list,{path:entry.path,name:entry.name,kind:entry.kind}])
    if (entry.kind === 'canvas') {
      if (split) {
        setNotice('')
        setActive(entry)
        onShowDocument()
      } else {
        onOpenCanvas(entry.path)
      }
      return
    }
    onShowDocument()
    setPercent(recall(key).documentZoom ?? 100)
    setLiveFor(null)
    setRich(!!recall(key).rich)
    setSourceMode(!!recall(key).sourceMode)
    setSaveError(false)
    setActive(previous => isPagedDocument(entry.kind) && previous?.path === entry.path ? previous : entry)
    run(async () => {
      const result = await requestWorkspace(desktop, 'workspaceRead', { path: entry.path, page, refresh })
      if (result.page) remember(key,{page:result.page})
      setActive({ ...entry, ...result })
      const marks=entry.kind==='markdown'&&result.text?.includes(CALL_OUT_MARKER)?readCallouts(result.text).items:[]
      if(marks.length){
        if(marks.some(i=>i.orphan))setNotice(loc('部分批注未能定位。请在空白处点一下，再点「插入 → 批注连线 → 已有批注」重新定位。','Some callouts need new anchors. Click a blank space and open Insert → Callout → Callouts.'))
        setRich(false)
        setLiveFor(key)
      }else if(entry.kind==='markdown' && recall(key).rich===undefined && /^```(?:doc|web|video)\s*$/m.test(result.text))setRich(true)
      setDraft(result.text ?? '')
    })
  }

  function handlePathsChanged(change) {
    setTabs(list=>list.flatMap(t=>{
      if (!under(t.path,change.oldPath)) return [t]
      if (change.type==='delete') return []
      const path=movedPath(t.path,change.oldPath,change.newPath)
      return [{...t,path,name:leaf(path)}]
    }))
    if (change.type === 'delete') {
      setActive(previous => previous && under(previous.path, change.oldPath) ? null : previous)
      const opened = normalize(currentFile?.path)
      if (opened && under(opened, normalize(change.oldAbsolute))) onPathRemoved?.(change.oldAbsolute)
      return
    }
    setActive(previous => {
      if (!previous) return previous
      const path = movedPath(previous.path, change.oldPath, change.newPath)
      return path === previous.path ? previous : { ...previous, path, name: leaf(path) }
    })
    onPathRenamed?.(change.oldAbsolute, change.newAbsolute)
  }

  function pickCanvas() { pickBoard('board') }
  function pickLogic() { pickBoard('circuit') }

  function pickBoard(mode) {
    if (busy || !active?.revision) return
    setWebPicker(null)
    setDocPicker(false)
    run(async () => {
      const {paths,kinds}=await requestWorkspace(desktop,'workspaceListCanvases',{root:projectRoot,classify:true})
      setCanvasPicker(chooseDiagram(mode,{document:active.path,paths,kinds}))
    })
  }

  function insertCanvas(event) {
    event.preventDefault()
    if (busy || canvasPicker?.document !== active?.path) return
    run(async () => {
      const {source,name}=canvasPicker
      const { newPath } = await requestWorkspace(desktop, 'workspaceEmbedCanvas', {
        root:projectRoot,path:active.path,source,name:diagramTitle(name),...diagramPayload(canvasPicker),
      })
      // End the asynchronous file operation before inserting into the read-only view.
      flushSync(()=>setBusy(false))
      if (!markdownEditor.current?.insertBlock('canvas', newPath)) throw new Error(loc('编辑器还未就绪，请稍后重试','The editor is still loading. Try again shortly.'))
      setCanvasPicker(null)
    })
  }

  function pickWeb(kind) {
    if (busy) return
    setCanvasPicker(null)
    setDocPicker(false)
    setWebPicker({ kind, url: '' })
  }

  function pickDoc() {
    if (busy) return
    setCanvasPicker(null)
    setWebPicker(null)
    setDocPicker(true)
  }

  function insertDoc(path) {
    if (busy) return
    if (markdownEditor.current?.insertBlock('doc', path)) {
      setDocPicker(false)
      setNotice('')
    } else setNotice(loc('编辑器还未就绪，请稍后重试。','The editor is still loading. Try again shortly.'))
  }

  function renderMarkdown(entry, mode) {
    if (busy) return
    run(async () => {
      const { newPath } = await requestWorkspace(desktop, 'workspaceRenderMarkdown', { path: entry.path, mode })
      open({ path: newPath, name: leaf(newPath), kind: 'markdown' })
      if (mode === 'edit') setSourceMode(true)
      setNotice(loc('已在「Markdown 副本」子文件夹创建副本，原文件未改动。','A copy is in the “Markdown 副本” subfolder. The original is unchanged.'))
    })
  }

  function insertWeb(event) {
    event.preventDefault()
    const url = webUrl(webPicker.url.trim())
    if (!url || (webPicker.kind === 'video' && !isYouTubeVideo(url) && !isBilibiliVideo(url))) {
      setNotice(webPicker.kind === 'video' ? loc('请输入 B 站或 YouTube 的视频链接。','Enter a Bilibili or YouTube video URL.') : loc('请输入有效的网页地址。','Enter a valid web address.'))
      return
    }
    if (markdownEditor.current?.insertBlock(webPicker.kind, url)) {
      setWebPicker(null)
      setNotice('')
    } else setNotice(loc('编辑器还未就绪，请稍后重试。','The editor is still loading. Try again shortly.'))
  }

  const save = useCallback(async () => {
    if (!dirty || busy || saveInFlight.current) return
    saveInFlight.current = true
    setSaving(true)
    setSaveError(false)
    setNotice('')
    try {
      const { revision } = await requestWorkspace(desktop, 'workspaceSave', {
        root:projectRoot, path: active.path, revision: active.revision, text: draft,
      })
      window.dispatchEvent(new CustomEvent('frock-doc-saved',{detail:{path:active.path,text:draft}}))
      setActive(previous => previous?.path === active.path ? { ...previous, text: draft, revision } : previous)
    } catch (error) {
      setSaveError(true)
      setNotice((uiLanguage()==='en'?`Autosave failed. ${error.message}`:`自动保存失败。 ${error.message}`))
    } finally {
      saveInFlight.current = false
      setSaving(false)
    }
  }, [active, busy, desktop, dirty, draft, projectRoot])

  useLayoutEffect(() => {
    onDirtyChange(dirty || saving || pendingImage)
  }, [dirty, saving, pendingImage, onDirtyChange])

  useEffect(() => {
    if (!dirty || busy || saving || saveError) return
    const timer = setTimeout(save, closePending ? 0 : prefs.saveDelay)
    return () => clearTimeout(timer)
  }, [busy, closePending, dirty, save, saveError, saving,prefs.saveDelay])

  // A single click requests an immediate save. Keep editing the current
  // document until every revision (including edits made in flight) is safe.
  const navigation = {open, closeTab, beside, onClose, onOpenCanvas, onOpenBeside}
  const navigationBlocked = navigationBusy || busy || siblingDirty || pendingImage || saveError || closePending
  function navigate(action, value) {
    if (navigationBlocked || closeResult.current) return
    if (!dirty && !saving && (latestEdit.current===null||latestEdit.current===draft)) return navigation[action]?.(value)
    pendingNavigation.current = {action, value, fileKey}
    setClosePending(true)
  }

  // Use the callbacks from the latest commit: the parent also observes
  // onDirtyChange and must see a clean pane when it opens the next canvas.
  useLayoutEffect(() => {
    if (!closePending || busy || saving || pendingImage || (dirty && !saveError)) return
    if(latestEdit.current!==null&&latestEdit.current!==draft)return
    const timer = setTimeout(() => {
      if(latestEdit.current!==null&&latestEdit.current!==draft)return
      const next = pendingNavigation.current
      pendingNavigation.current = null
      closeResult.current?.resolve(!saveError)
      closeResult.current = null
      setClosePending(false)
      if (next && next.fileKey === fileKey && !saveError && !navigationBusy && !siblingDirty)
        navigation[next.action]?.(next.value)
    }, 0)
    return () => clearTimeout(timer)
  })

  function editMarkdown(text) {
    latestEdit.current=text===draft?null:text
    setDraft(text)
    setSaveError(false)
  }

  const treeBlocked = navigationBusy || dirty || saving || pendingImage || closePending

  function pathsChanged(change) {
    handlePathsChanged(change)
    onSiblingPathChange?.(change)
  }

  function assistantNote() {
    if (!visible || !writing || busy || closePending) return null
    const area = pane.current?.querySelector('.markdown-source')
    const control = document.activeElement
    const dom = window.getSelection()
    const body=annotated?annotations.body:draft
    let selection
    if (area) selection = sourceRange(draft,area.selectionStart,area.selectionEnd)
    else if (pane.current?.contains(control) && control.matches('textarea,input')) {
      const value = control.value.slice(control.selectionStart,control.selectionEnd)
      if (control.closest('.markdown-workspace') && value.trim()) selection = {text:value}
    } else {
      selection = markdownEditor.current?.assistantSelection?.(body)
      const root = pane.current?.querySelector('.markdown-workspace')
      if (!selection && !dom?.isCollapsed && root?.contains(dom?.anchorNode) && root.contains(dom?.focusNode)) {
        const text = dom.toString()
        if (text.trim()) selection = {text}
      }
    }
    return {key:fileKey, name:active.name, text:body, selection}
  }
  useEffect(()=>{
    if (visible) window.dispatchEvent(new Event('frock-assistant-note'))
  },[visible,fileKey,draft,busy,writing,sourceMode,rich])

  useImperativeHandle(ref, () => ({
    assistantNote,
    assistantApply(change) {
      if (navigationBusy || pendingImage || saveError || !matchesChange(assistantNote(),change)) return false
      if (continuous && (annotated||!draft.includes('\r'))) return !!markdownEditor.current?.assistantApply(change)
      editMarkdown(change.after)
      // The classic and rich editors keep a parsed copy of their initial text.
      if (!sourceMode && !continuous) setEditorReset(n=>n+1)
      return true
    },
    openEntry(entry) {
      if (folder && !treeBlocked && !busy) open(entry)
    },
    focusFile(path) {
      if (!visible || active?.path !== path) return false
      pane.current?.focus()
      return true
    },
    dismiss() {
      if (dirty || saving || busy || pendingImage) return false
      setActive(null)
      setDraft('')
      setNotice('')
      setCanvasPicker(null)
      setWebPicker(null)
      setDocPicker(false)
      return true
    },
    updateEntryPath: handlePathsChanged,
    prepareClose() {
      pendingNavigation.current = null
      if (closeResult.current) return closeResult.current.promise
      if (!dirty && !saving && !pendingImage && (latestEdit.current===null||latestEdit.current===draft)) return null
      const job = {}
      job.promise = new Promise(resolve => { job.resolve = resolve })
      closeResult.current = job
      setClosePending(true)
      return job.promise
    },
    openPdf(path, page) {
      if (folder && !treeBlocked && !busy) open({ path, name: leaf(path), kind: 'pdf' }, page)
    },
    openMarkdown(path) {
      if (folder && !treeBlocked && !busy) open({ path, name: leaf(path), kind: 'markdown' })
    },
  }))


  useLayoutEffect(()=>{
    if(zen&&pane.current&&!pane.current.contains(document.activeElement))pane.current.focus({preventScroll:true})
  },[zen])
  const mode=sourceMode?1:rich?2:0
  // Keep the original point through the lazy switch to the editor that owns
  // callout metadata. Only transfer an unambiguous rendered text selection.
  useLayoutEffect(()=>{
    if(!visible||!writing||busy||pendingImage||closePending||(continuous&&!sourceMode))return
    function mark(e){
      if(e.defaultPrevented||!['question','underline','textFrame'].includes(e.detail))return
      const root=pane.current?.querySelector('.markdown-workspace')
      const hit=e.pointer?document.elementFromPoint(e.pointer.clientX,e.pointer.clientY):document.activeElement
      if(!root?.contains(hit)||hit.closest('.ic-board,.ic-window,.cm-panel,dialog,.inline-cell-input'))return
      e.preventDefault()
      const selection=e.detail!=='question'&&root.contains(document.activeElement)?assistantNote()?.selection:null
      pendingMark.current={fileKey,kind:e.detail,pointer:e.pointer,selection}
      setLiveFor(fileKey)
      changeMode(0)
    }
    document.addEventListener('frock-quick-mark',mark)
    return ()=>document.removeEventListener('frock-quick-mark',mark)
  })
  useLayoutEffect(()=>()=>{pendingMark.current=null},[fileKey,visible])
  function annotate(){
    if(busy||pendingImage||!writing)return
    if(continuous&&!sourceMode){
      setLiveFor(fileKey)
      if(!saveError)setNotice('')
      markdownEditor.current?.callout()
      return
    }
    setLiveFor(fileKey)
    changeMode(0)
    if(continuous)requestAnimationFrame(()=>markdownEditor.current?.callout())
    else setNotice(loc('已切换到实时编辑。选中文字后，右键选择「批注连线」。','Switched to Live. Select text, then right-click and choose Callout.'))
  }
  function changeMode(i){
    if(i===2&&annotated){
      setNotice(loc('这篇笔记含批注连线，请用实时编辑或源码模式，以免丢失批注。','This note has callouts. Use Live or Source to preserve them.'))
      return
    }
    setSourceMode(i===1)
    if(i!==1){setRich(i===2);remember(fileKey,{rich:i===2})}
  }
  function discard(){
    if (!window.confirm(saveError?loc('载入磁盘上的最新内容？未另存的修改将从编辑器中移除。','Reload the latest version from disk? You will lose any changes you have not saved elsewhere.'):loc('放弃这次还没有保存的修改？','Discard unsaved changes?'))) return
    if (saveError) {
      run(async()=>{
        const result=await requestWorkspace(desktop,'workspaceRead',{path:active.path,root:projectRoot,allowMissing:true})
        if(result.removed){
          setTabs(items=>items.filter(item=>item.path!==active.path))
          setActive(null)
          editMarkdown('')
          if(!split)onClose()
          return
        }
        setActive({...active,...result})
        editMarkdown(result.text)
        setEditorReset(previous=>previous+1)
      })
      return
    }
    editMarkdown(active.text)
    setEditorReset(previous=>previous+1)
    setNotice('')
  }
  function beside(entry){

    if (!entry) return
    if (entry.kind==='markdown' && active?.path===entry.path) {
      setActive(null)
      setTabs(list=>list.filter(t=>t.path!==entry.path))
      if(!split) onClose()
      requestAnimationFrame(()=>onOpenBeside(entry))
    } else onOpenBeside(entry)
  }
  function insertDiagram(){
    const sample=loc('flowchart LR\n  A[开始] --> B[完成]','flowchart LR\n  A[Start] --> B[Finish]')
    if(!markdownEditor.current?.insertBlock('mermaid',sample))
      setNotice(loc('编辑器还未就绪，请稍后重试。','The editor is still loading. Try again shortly.'))
  }
  function insertCode(){
    if(!sourceMode||continuous){
      if(!markdownEditor.current?.codeBlock()) setNotice(loc('编辑器还未就绪，请稍后重试。','The editor is still loading. Try again shortly.'))
      return
    }
    const field=pane.current.querySelector('.markdown-source')
    const {selectionStart:a,selectionEnd:b}=field
    const selected=field.value.slice(a,b)
    const width=(selected.match(/`+/g)||[]).reduce((size,v)=>Math.max(size,v.length+1),3)
    const marker='`'.repeat(width)
    const prefix=(a?'\n\n':'')+marker+'\n'
    field.setRangeText(prefix+selected+'\n'+marker+(b<field.value.length?'\n\n':''),a,b,'end')
    editMarkdown(field.value)
    field.focus()
    field.setSelectionRange(a+prefix.length,a+prefix.length+selected.length)
  }
  function insertTable(rows,cols){
    if(!sourceMode||continuous){
      if(!markdownEditor.current?.insertTable(rows,cols)) setNotice(loc('编辑器还未就绪，请稍后重试。','The editor is still loading. Try again shortly.'))
      return
    }
    const field=pane.current.querySelector('.markdown-source')
    const newline=draft.indexOf('\n',field.selectionEnd)
    const end=newline<0?draft.length:newline
    const before=draft.slice(0,end)
    const prefix=before+(before?'\n\n':'')
    editMarkdown(prefix+newTable(rows,cols)+'\n'+draft.slice(end))
    requestAnimationFrame(()=>{
      field.focus()
      field.setSelectionRange(prefix.length+2,prefix.length+2)
    })
  }
  useLayoutEffect(()=>{
    const el=pane.current
    if(!visible||!writing||!el||busy||pendingImage)return
    const handle=({detail:id})=>{
      const editor=markdownEditor.current
      if(id==='versions')showVersions(true)
      else if(id==='callout')annotate()
      else if(id==='table')insertTable(3,3)
      else if(id==='liveMode'||id==='richMode')changeMode(id==='liveMode'?0:2)
      else if(['quote','list','task','number'].includes(id))editor?.format?.(id)
    }
    el.addEventListener('frock-writing-command',handle)
    return ()=>el.removeEventListener('frock-writing-command',handle)
  })
  const menu=useWritingMenu({fileKey,mode,editor:markdownEditor,pane,desktop,notice:setNotice,
    locked:busy||pendingImage,change:editMarkdown,insertImage:pictures.pick,insertCode,insertTable,
    pickCanvas,pickLogic,annotate,changeMode,setImmersive,zen})
  const scale=zoomable && <div className="reader-scale" role="group" aria-label={loc("文档缩放",'Document zoom')} onMouseDown={e=>e.preventDefault()}>
            <button disabled={percent<=50} title={titleWithKey(loc('缩小','Zoom out'),'zoomOut')} onClick={()=>resizeDocument(percent-10)}>−</button>
            <button title={titleWithKey(loc('恢复原始大小','Actual size'),'zoomReset')} onClick={()=>resizeDocument(100)}>{percent}%</button>
            <button disabled={percent>=300} title={titleWithKey(loc('放大','Zoom in'),'zoomIn')} onClick={()=>resizeDocument(percent+10)}>+</button>
          </div>

  return <>
    {!split && <ProjectTree desktop={desktop} treeHost={treeHost} folder={folder} currentFile={currentFile}
      selectedPath={routeRight?rightPath:visible?active?.path:undefined} routeRight={routeRight}
      visible={visible} blocked={treeBlocked || busy || siblingDirty || canvasWriting} navigationBlocked={navigationBlocked}
      onOpen={entry=>navigate(routeRight ? 'onOpenBeside' : 'open',entry)} onOpenBeside={entry=>navigate('onOpenBeside',entry)}
      onNewBoard={onNewBoard} onOpenProject={onOpenProject}
      onRestoreDraft={onRestoreDraft} onPathsChanged={pathsChanged} onRenderMarkdown={renderMarkdown} />}
    {visible && <section className={`folder-workspace folder-document${split ? ' split-document' : ''}`} aria-label={split ? loc('右侧文件','Right pane') : loc('项目文档','Project document')} ref={pane} tabIndex={-1} data-writing={writing} data-zen={zen}
      onPointerDownCapture={e=>{
        if(e.target.closest('.document-markdown,.moge')) selectedCell.current=e.target.closest('th,td')
      }} onKeyDownCapture={event => {
    if (event.nativeEvent.isComposing || event.target.closest('.ic-board,dialog') || writingKeys(event)) return
    const command = event.ctrlKey || event.metaKey
    const visualMarkdown = active?.kind === 'markdown' && active.revision && !sourceMode && !isCalendar
    if (!command) return
    if (rich && visualMarkdown && event.altKey && !event.shiftKey && ['KeyW', 'KeyV'].includes(event.code)) {
      event.preventDefault()
      event.stopPropagation()
      if (!event.repeat) pickWeb(event.code === 'KeyV' ? 'video' : 'web')
      return
    }
    if ((rich||continuous) && visualMarkdown && event.shiftKey && event.code === 'KeyB') {
      event.preventDefault()
      event.stopPropagation()
      if (!event.repeat) pickCanvas()
      return
    }
    const calendarInput = event.target.closest('.week-task-form input')
    if (event.key.toLowerCase() === 's') {
      event.preventDefault()
      if (calendarInput && !busy) {
        calendarInput.blur()
        requestAnimationFrame(() => saveButton.current?.click())
      } else if (dirty && !busy) save()
    } else if (event.key === '/' && isCalendar && active.revision && !busy) {
      event.preventDefault()
      if (!event.repeat) {
        calendarInput?.blur()
        setSourceMode(previous => !previous)
      }
    }
  }}>
        <FileStrip tabs={tabs} active={active?.path} blocked={navigationBlocked} right={split}
          open={entry=>navigate('open',entry)} close={entry=>navigate('closeTab',entry)}
          beside={entry=>navigate('beside',entry)} back={writing?()=>navigate('onClose'):null}>
          {writing&&<WriterTools annotate={annotate} key={active.path} simple={prefs.simpleTools} editor={markdownEditor} busy={busy||pendingImage} insertImage={pictures.pick} mode={mode} changeMode={changeMode}
            historyPanel={()=>showVersions(true)} continuous={continuous} canvas={pickCanvas} logic={pickLogic} outline={!!outlineHost} toggleOutline={toggleOutline} focusMode={focusMode} toggleFocus={()=>setFocusMode(v=>!v)}
            typewriter={typewriter} toggleTypewriter={()=>setTypewriter(v=>!v)} zen={()=>setImmersive(true)}
            move={()=>beside(active)} right={split} blocked={treeBlocked||busy||siblingDirty}
            insertDiagram={insertDiagram} insertCode={insertCode} insertTable={insertTable}
            embeds={<div className="markdown-view-tools" role="group" aria-label={loc("Markdown 视图",'Markdown view')}>
              <button type="button" disabled={busy} title={loc("插入电路图",'Insert circuit')} onClick={pickLogic}>{loc('电路图','Circuit')}</button>
              <button type="button" disabled={busy} title={titleWithKey(loc('插入白板','Insert whiteboard'),'canvas')} onClick={pickCanvas}>{loc('白板','Whiteboard')}</button>
              <button type="button" disabled={busy} title={titleWithKey(loc('插入网页','Embed web page'),'web')} onClick={() => pickWeb('web')}>{loc('网页','Web page')}</button>
              <button type="button" disabled={busy} title={titleWithKey(loc('插入视频','Embed video'),'video')} onClick={() => pickWeb('video')}>{loc('视频','Video')}</button>
              <button type="button" disabled={busy} onClick={insertDiagram}>{loc('流程图','Flowchart')}</button>
              <button type="button" disabled={busy} title={loc("插入文档（内联渲染另一个 Markdown 文件）",'Embed another Markdown document')} onClick={pickDoc}>{loc('文档','Document')}</button>
            </div>}>
            <TableExport selectedCell={selectedCell} key={active.path} desktop={desktop} active={active} disabled={treeBlocked || busy || siblingDirty} beside={onOpenBeside}/>
            <button type="button" className="document-discard" disabled={!dirty || busy || saving} onClick={discard}><Icon name="undo" size={16}/>{loc('放弃更改','Discard changes')}</button>
          </WriterTools>}
        </FileStrip>
        {(active || split) && !writing && <div className="document-bar">
          <button type="button" disabled={navigationBlocked} onClick={()=>navigate('onClose')}>{split ? loc('关闭右侧','Close right pane') : loc('返回画布','Back to canvas')}</button>
          {scale}
          <h3 title={active?.name}>{active?.name ?? loc('右侧文件','Right pane')}</h3>
          {isCalendar && active.revision && <>
            <button type="button" disabled={busy} aria-pressed={sourceMode} title={titleWithKey(loc('切换 Markdown 源码','Toggle Markdown source'),'source')}
              onClick={()=>setSourceMode(v=>!v)}>{sourceMode?loc('返回日历','Back to calendar'):loc('查看源码','View source')}</button>
            {sourceMode&&<QuickTable disabled={busy} insert={insertTable}/>}
            <TableExport selectedCell={selectedCell} key={active.path} desktop={desktop} active={active} disabled={treeBlocked || busy || siblingDirty} beside={onOpenBeside}/>
            <button type="button" className="document-discard" disabled={!dirty || busy || saving} onClick={discard}><Icon name="undo" size={16}/>{loc('放弃更改','Discard changes')}</button>
            <span className="document-save-status" role="status">
              {saving ? loc('保存中','Saving') : saveError ? loc('保存失败','Save failed') : dirty ? loc('待保存','Unsaved') : loc('已保存','Saved')}
            </span>
            <button ref={saveButton} type="button" disabled={busy || saving || !dirty}
              onClick={save}>{saveError ? loc('重试保存','Retry save') : loc('立即保存','Save now')}</button>
          </>}
          {isPagedDocument(active?.kind) &&
            <button type="button" disabled={busy} onClick={() => open(active, active.page || 1, true)}>{loc('刷新预览','Refresh preview')}</button>}
          {active?.kind === 'code' &&
            <button type="button" disabled={busy} onClick={() => open(active)}>{loc('刷新','Refresh')}</button>}
          {active?.kind === 'office' &&
            <button type="button" className="primary" disabled={busy} onClick={() => run(async () => {
              await requestWorkspace(desktop, 'workspaceEditOffice', { path: active.path })
              setNotice(loc('已打开办公软件。保存后可以刷新预览。','Opened in the office app. Refresh this preview after saving.'))
            })}>{loc('在办公软件中编辑','Edit in office app')}</button>}
        </div>}
        {webPicker && rich && !sourceMode && <form className="markdown-canvas-picker" onSubmit={insertWeb}
          onKeyDown={event => { if (event.key === 'Escape') setWebPicker(null) }}>
          <label>{webPicker.kind === 'video' ? loc('视频地址','Video URL') : loc('网页地址','Web address')} <input autoFocus required placeholder="https://"
            value={webPicker.url} onChange={event => setWebPicker({ ...webPicker, url: event.target.value })} /></label>
          <button type="submit" disabled={busy}>{loc('插入','Insert')}</button>
          <button type="button" onClick={() => setWebPicker(null)}>{loc('取消','Cancel')}</button>
        </form>}
        {(rich||continuous) && canvasPicker && canvasPicker.document === active?.path && !sourceMode && <form
          className="markdown-canvas-picker markdown-logic-picker" aria-label={loc("插入逻辑图",'Insert diagram')}
          onSubmit={insertCanvas} onKeyDown={event => { if (event.key === 'Escape') setCanvasPicker(null) }}>
          <LogicSource picker={canvasPicker} change={setCanvasPicker} busy={busy}/>
          {!canvasPicker.source && <label>{loc('名称','Name')} <input value={canvasPicker.name} required disabled={busy}
            onChange={event => setCanvasPicker({ ...canvasPicker, name: event.target.value, customName: !!event.target.value.trim() })} /></label>}
          <div className="canvas-picker-actions">
            <button type="submit" disabled={busy || (!canvasPicker.source && !diagramTitle(canvasPicker.name))}>{loc('插入','Insert')}</button>
            <button type="button" onClick={() => setCanvasPicker(null)}>{loc('取消','Cancel')}</button>
          </div>
        </form>}
        {rich && docPicker && !sourceMode && <div className="markdown-canvas-picker markdown-doc-picker">
          <DocumentFilePicker desktop={desktop} folder={folder} startPath="." kind="markdown" format="Markdown"
            linkedPaths={new Set()} onChoose={insertDoc} />
          <button type="button" onClick={() => setDocPicker(false)}>{loc('取消','Cancel')}</button>
        </div>}
        {outlineHost&&!writing&&createPortal(<div className="index-empty"><Icon name="chapterTree" size={26}/>
          <strong>{busy?loc('正在读取文档…','Loading document…'):active?loc('此文件没有标题大纲','No headings in this file'):loc('尚未打开文档','No open document')}</strong>
          <p>{loc('打开 Markdown 文件后，可按章节跳转。','Open a Markdown file to navigate its headings.')}</p>
          <button onClick={showFiles}>{loc('查看文件树','Show files')}</button></div>,outlineHost)}
        {outlineHost&&sourceMode&&!continuous&&writing&&<SourceIndex key={fileKey} host={outlineHost} fileKey={fileKey} text={draft} pane={pane}/>}
        {split && !active && <p className="folder-status">{loc('点击此栏，再从左侧文件树选择文件。也可按住 Shift 点击文件在右栏打开。','Click here, then choose a file on the left. You can also Shift-click a file to open it on the right.')}</p>}
        {split && active?.kind === 'canvas' &&
          <SplitCanvasPreview path={active.path} desktop={desktop} openCanvas={onOpenCanvas}
            doc={normalize(currentFile?.path)===normalize(fileKey)?calendarBoard:
              calendarDrafts.find(draft=>normalize(draft.file?.path)===normalize(fileKey))?.doc} />}
        {versions&&active?.kind==='markdown'&&<Versions desktop={desktop} path={active.path} root={projectRoot} draft={draft} close={()=>showVersions(false)}/>}
        {pictures.issue&&<p className="folder-status" role="status">{pictures.issue} <button onClick={pictures.dismiss}>{loc('关闭','Dismiss')}</button></p>}
        {notice && <p className="folder-status" data-save-error={saveError} role="status">{notice} {saveError&&<><button onClick={()=>showVersions(true)}>{loc('另存副本','Save a copy')}</button>
          <button disabled={busy||saving||pendingImage} onClick={discard}>{loc('重新载入磁盘文件','Reload from disk')}</button></>}</p>}
        {busy && <p className="folder-status" role="status">{loc('正在处理…','Working…')}</p>}
        {active?.kind === 'markdown' && active.revision && (isCalendar && !sourceMode ?
          <WeeklyCalendar key={active.path} text={draft} onChange={editMarkdown} readOnly={busy}
            cardTasks={calendarTasks()} onOpenCard={onOpenCalendarTask} navigationBlocked={dirty || saving || busy || navigationBusy} /> :
          <div className="markdown-workspace" onContextMenu={writing?menu.open:undefined} {...(writing?pictures.events:{})} data-moge={!rich||sourceMode} style={{'--reader-scale':percent/100}} key={active.path}>
          {writing&&<>
            <input type="file" aria-label={loc("选择本地图片",'Choose local images')} ref={pictures.input} hidden multiple accept={imageAccept} onChange={pictures.chosen}/>
            <i hidden ref={pictures.caret} className="picture-drop-caret" aria-hidden="true"/>
          </>}
          {sourceMode&&!continuous ? <textarea ref={sourceSurface} className="markdown-source" aria-label={loc("Markdown 源码",'Markdown source')} autoFocus spellCheck={false}
            value={draft} readOnly={busy} onChange={event => editMarkdown(event.target.value)} /> :
            <Suspense fallback={<p className="folder-status" role="status">{loc('正在打开 Markdown 编辑器…','Opening Markdown editor…')}</p>}>
              {!rich?<NativeEditor sourceMode={sourceMode} pendingMark={pendingMark} prefs={prefs} showSource={()=>setSourceMode(true)} openCanvas={path=>navigate('onOpenCanvas',path)}
                images={pictures.images} owner={active.path} fileKey={fileKey} key={editorReset} ref={markdownEditor}
                text={draft} onChange={editMarkdown} desktop={desktop} openLink={openLink} readOnly={busy}
                outline={outlineHost} focusMode={focusMode} typewriter={typewriter}
                openChild={path=>{
                  if(siblingDirty||navigationBusy)setNotice(loc('请先保存另一栏的文档。','Save the document in the other pane first.'))
                  else if(path!==active.path)onOpenBeside?.({path,name:leaf(path),kind:'markdown'})
                }}/>:<DocumentMarkdown images={pictures.images} owner={active.path} fileKey={fileKey} key={editorReset} ref={markdownEditor} text={draft} onChange={editMarkdown} openLink={openLink} desktop={desktop}
                loadCanvas={path => requestWorkspace(desktop, 'workspaceCanvasPreview', { path })}
                openCanvas={path=>navigate('onOpenCanvas',path)}
                openDocument={path=>navigate('onOpenBeside',{path,name:leaf(path),kind:'markdown'})}
                readOnly={busy} outline={outlineHost} focusMode={focusMode} typewriter={typewriter} />}
            </Suspense>}
          </div>)}
        {writing&&menu.popup}
        {writing&&<WritingStatus text={draft} sourceMode={sourceMode} rich={rich} toggleSource={()=>setSourceMode(v=>!v)}
          scale={scale} zen={zen} exit={()=>setImmersive(false)} save={save} dirty={dirty} saving={saving||pendingImage} saveError={saveError} busy={busy||pendingImage}/>}
        {active?.kind === 'code' && active.text !== undefined &&
          <Suspense fallback={<p className="folder-status" role="status">{loc('正在打开代码查看器…','Opening code viewer…')}</p>}>
            <CodeViewer key={fileKey} fileKey={fileKey} text={active.text} name={active.name} />
          </Suspense>}
        {isPagedDocument(active?.kind) && active.image && <>
          <div className="office-pages">
            <button type="button" disabled={busy || active.page <= 1} onClick={() => open(active, active.page - 1)}>{loc('上一页','Previous')}</button>
            <span>{active.page} / {active.pages}</span>
            <button type="button" disabled={busy || active.page >= active.pages} onClick={() => open(active, active.page + 1)}>{loc('下一页','Next')}</button>
          </div>
          <div className={`office-paper${active.kind === 'pdf' ? ' pdf-paper' : ''}`} key={active.path+':'+active.page} style={{'--reader-scale':percent/100}}>
            <img onLoad={e=>{
              if(active.kind!=='pdf') return
              const img=e.currentTarget
              img.style.setProperty('--paper-ratio',img.naturalWidth/img.naturalHeight)
              const box=img.parentElement
              box.scrollLeft=(box.scrollWidth-box.clientWidth)/2
            }} src={active.image} alt={(uiLanguage()==='en'?`${active.name}, page ${active.page}`:`${active.name}，第 ${active.page} 页`)} />
          </div>
        </>}
    </section>}
  </>
}
