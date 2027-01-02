import {cardFenceInput} from './cardFence'
import {t,useLanguage} from './i18n.js'
import {hint,titleWithKey,useShortcuts} from './shortcuts'
import {useVisibleCards} from './useVisibleCards'
import {useSettings,settings,configure} from './studioPreferences'
import {arrangeFlow} from './boardStudio'
import FloatingTools from './FloatingTools'
import StudioSettings from './StudioSettings'
import Versions from './Versions'
import {flushCanvases,refreshInlineCanvas} from './inlineSession'
import { recall, remember } from './readingPosition'
import { align } from './align'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import appIcon from '../desktop/io.moyu.Canvas.svg'
import Icon from './Icons'
import ActionMenu from './ActionMenu'
import {boardActions} from './boardActions'
import FolderWorkspace from './FolderWorkspace'
import {SidebarTabs,BoardIndex} from './Sidebar'
import AiPanel from './AiPanel'
import CardTextEditor from './CardTextEditor'
import {FormulaText} from './Formula'
import { BlockMarkdown, DocumentCardPreview, DocumentLinkSettings, MarkdownPreviewStack } from './MarkdownCard'
import WebPreview from './WebPreview'
import { applyPlan } from './ai/canvasPlan'
import { anchor, arrowHead, blockAnchor, blockBounds, boundaryPoint, cardBlocks, colorOf, colors, connectionPath, defaultCardTone, defaultEdgeTone, edgeBend, edgeRoute, example, id, markdownLinks, parseCanvas, pdfLinks, resizeBlockBounds, sides } from './canvas'
import { isBilibiliVideo, webContent, webUrl } from './webLinks'
import { cardText, textCardTitle } from './cardTitles'
import './App.css'
import './WritingChrome.css'
import './Sidebar.css'
import {bindRegion} from './regionSelect'
import {BoardFooter,EmptyBoard,SelectionBar,CardActions,BoardMenu} from './BoardTools'
import {frameView,railWidth,groupBounds,gridStep,zoomFrom,marqueeBounds,intersecting,movingIds,selectionFor,copySelection,arrange,freeCardPosition} from './boardGeometry'
import {layoutEdges} from './edgeLayout'
import CanvasQuickMarks from './CanvasQuickMarks'
import {canvasExtents,canvasMarks} from './canvasMarks'
import './Board.css'
import LogicBoard from './LogicBoard'
import DiagramAI from './DiagramAI'
import {drawingNodes,isDrawing} from './ai/diagramPlan'
import {flushSync} from 'react-dom'
import {useProjectAutosave} from './useProjectAutosave'
import {useCanvasHistory} from './useCanvasHistory'
import NewLogicDialog from './NewLogicDialog'
import {fitLogic} from './logicEdits'
import {newDiagram} from './diagramChoices'
import {CardOverview, OverviewPeek} from './CardOverview'
import {readingView, overviewWire} from './boardOverview'
import ProjectBar, { ProjectPicker } from './ProjectBar'

const storageKey = 'moyu-canvas'
const desktop = window.frockDesktop ?? window.webkit?.messageHandlers?.canvas
window.frockDesktop?.onResult(detail => {
  window.dispatchEvent(new CustomEvent('canvas-result', { detail }))
})
const initialView = { x: 30, y: 36, k: 1 }
const edgeHitRadius = 7
const defaultCardFontSize = 14
const cardFontSizes = [10, 12, defaultCardFontSize, 16, 18, 20, 24, 28, 32, 36]
const resizeHandles = [
  ['top', 0, -1, 'ns-resize'], ['right', 1, 0, 'ew-resize'],
  ['bottom', 0, 1, 'ns-resize'], ['left', -1, 0, 'ew-resize'],
  ['top-left', -1, -1, 'nwse-resize'], ['top-right', 1, -1, 'nesw-resize'],
  ['bottom-left', -1, 1, 'nesw-resize'], ['bottom-right', 1, 1, 'nwse-resize'],
]
const directions = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }
const colorNames = () => [t("默认", "Default"), t("红色", "Red"), t("橙色", "Orange"), t("黄色", "Yellow"), t("绿色", "Green"), t("青色", "Teal"), t("紫色", "Purple")]
const routeChoices = [
  { value: 'straight', get label() { return t("直线", "Straight") }, icon: 'routeStraight' },
  { value: 'curve', get label() { return t("曲线", "Curved") }, icon: 'routeCurve' },
  { value: 'elbow', get label() { return t("直角折线", "Right angles") }, icon: 'routeElbow' },
]
const edgeRoutes = [{ value: 'auto', get label() { return t("自动", "Auto") }, icon: 'routeAuto' }, ...routeChoices]
const strokeChoices = [
  { value: 'solid', get label() { return t("实线", "Solid") }, icon: 'strokeSolid' },
  { value: 'dashed', get label() { return t("虚线", "Dashed") }, icon: 'strokeDashed' },
]
const arrowOptions = [
  { value: 'end', get label() { return t("向终点", "Forward") }, icon: 'arrowEnd', fromEnd: 'none', toEnd: 'arrow' },
  { value: 'both', get label() { return t("双向", "Both ways") }, icon: 'arrowBoth', fromEnd: 'arrow', toEnd: 'arrow' },
  { value: 'start', get label() { return t("向起点", "Backward") }, icon: 'arrowStart', fromEnd: 'arrow', toEnd: 'none' },
  { value: 'none', get label() { return t("无箭头", "None") }, icon: 'strokeSolid', fromEnd: 'none', toEnd: 'none' },
]

function edgeArrowOption(edge) {
  const fromEnd = edge.fromEnd === 'arrow' ? 'arrow' : 'none'
  const toEnd = edge.toEnd === 'none' ? 'none' : 'arrow'
  return arrowOptions.find(option => option.fromEnd === fromEnd && option.toEnd === toEnd).value
}

function load(cloudBoard) {
  try {
    const saved = cloudBoard !== undefined ? cloudBoard :
      desktop ? window.canvasInitial : JSON.parse(localStorage.getItem(storageKey))
    const file = typeof saved?.file?.path === 'string' && typeof saved?.file?.revision === 'string' ? saved.file : null
    return saved ? { title: typeof saved.title === 'string' ? saved.title : t("未命名白板", "Untitled board"), doc: parseCanvas(saved.doc), file, dirty: saved.dirty ?? (cloudBoard === undefined) } : { doc: parseCanvas(example), title: t("灵感工作台", "Idea workspace") }
  } catch {
    return { doc: parseCanvas(example), title: t("灵感工作台", "Idea workspace") }
  }
}

function loadCanvasDrafts() {
  const drafts = desktop ? window.canvasInitial?.drafts : null
  if (!Array.isArray(drafts)) return []
  return drafts.flatMap(draft => {
    if (typeof draft?.title !== 'string' ||
      (draft.file !== null && (typeof draft.file?.path !== 'string' || typeof draft.file?.revision !== 'string'))) return []
    try {
      return [{ ...draft, doc: parseCanvas(draft.doc) }]
    } catch {
      return []
    }
  })
}

function fileTitle(filename) {
  return filename.replace(/\.(?:logic\.canvas|canvas|json)$/i, '') || t("未命名白板", "Untitled board")
}

function frameBounds({ start, x, y }) {
  const width = Math.max(120, Math.abs(x))
  const height = Math.max(80, Math.abs(y))
  return { x: start.x - (x < 0 ? width : 0), y: start.y - (y < 0 ? height : 0), width, height }
}

function fittedView(stage,nodes,focus=false) {
  return frameView(stage.clientWidth,stage.clientHeight,nodes,focus)
}

function persistLocal(board) {
  try {
    if (desktop) desktop.postMessage(JSON.stringify({ action: 'store', board }))
    else {
      localStorage.setItem(storageKey, JSON.stringify(board))
      window.dispatchEvent(new CustomEvent('canvas-result', { detail: { action: 'store' } }))
    }
  } catch {
    window.dispatchEvent(new CustomEvent('canvas-result', { detail: { error: t("本地自动保存失败", "Local autosave failed"), action: 'store' } }))
  }
}

function BoardQuickMenu({point,close,...props}){
  return <ActionMenu point={point} label={t("画布操作", "Canvas actions")} items={boardActions({...props,shortcut:hint})} close={close}/>
}

function Tool({ icon, label, active, children, ...props }) {
  return <button type="button" title={label} data-tip={label.split(' · ')[0]} aria-label={label} aria-pressed={active} {...props}>
    <Icon name={icon} />{children}
  </button>
}

function EdgeChoices({ label, choices, value, onChange, inToolbar = false }) {
  return <div className={`edge-choice-group${inToolbar ? ' edge-choice-toolbar controls' : ''}`} onPointerDown={event=>event.stopPropagation()} role="group" aria-label={label}>
    {!inToolbar && <span className="edge-choice-label">{label}</span>}
    <div className="edge-choice-buttons">
      {choices.map(choice => <button type="button" key={choice.value} title={choice.label}
        aria-label={choice.label} aria-pressed={value === choice.value}
        onClick={() => { if (value !== choice.value || value === 'auto') onChange(choice.value) }}>
        <Icon name={choice.icon} size={20} /><span>{choice.label}</span>
      </button>)}
    </div>
  </div>
}

function nameOf(node,emptyTitle=t("空白卡片", "Empty card")) {
  if (node.type === 'group') return node.label || t("未命名分组", "Untitled group")
  if (node.moyuTitle) return node.moyuTitle
  if (node.type === 'file') return node.file
  if (node.type === 'link') return node.url
  const first=cardText(node).trim().split('\n',1)[0].replace(/^#{1,6}\s+/, '')
  return textCardTitle(node, first || emptyTitle)
}

function openWebLink(url) {
  if (desktop) desktop.postMessage(JSON.stringify({ action: 'openLink', url }))
  else window.open(url, '_blank', 'noopener,noreferrer')
}

function WebLinkSettings({ node, onChange }) {
  const stored = node.type === 'link' ? node.url : node.moyuWebUrl
  const [address, setAddress] = useState(stored || '')
  const [error, setError] = useState(false)
  const field = node.type === 'link' ? 'url' : 'moyuWebUrl'
  return <details className="web-link-settings">
    <summary><Icon name="globe" size={16} />{t("网页链接显示", "Link preview")}</summary>
    <form onSubmit={event => {
      event.preventDefault()
      const url = webUrl(address.trim())
      if (!url) { setError(true); return }
      setError(false)
      setAddress(url)
      if (url !== stored) onChange({ [field]: url })
    }}>
      <label>{t("网页地址", "Web address")}
        <input value={address} placeholder="https://…" onChange={event => {
          setAddress(event.target.value)
          setError(false)
        }} />
      </label>
      {error && <small role="alert">{t("请输入有效的 HTTP 或 HTTPS 链接", "Enter a valid HTTP or HTTPS address")}</small>}
      <div className="web-link-actions">
        <button type="submit">{stored ? t("更新链接", "Update link") : t("添加链接", "Add link")}</button>
        {stored && node.type === 'text' && <button type="button" onClick={() => {
          setAddress('')
          setError(false)
          onChange({ [field]: undefined })
        }}>{t("移除链接", "Remove link")}</button>}
      </div>
    </form>
    <label>{t("显示方式", "Display")}
      <select value={node.moyuWebDisplay || 'auto'}
        onChange={event => onChange({ moyuWebDisplay: event.target.value === 'auto' ? undefined : event.target.value })}>
        <option value="auto">{t("自动", "Auto")}</option>
        <option value="cover">{t("大封面", "Large cover")}</option>
        <option value="compact">{t("紧凑预览", "Compact preview")}</option>
        <option value="link">{t("仅显示链接", "Link only")}</option>
      </select>
    </label>
  </details>
}

function ReferenceCardContent({ node }) {
  const url = node.type === 'link' && webUrl(node.url)
  return url ? <div className="card-content web-preview-content">
    <WebPreview key={url} url={url} display={node.moyuWebDisplay} desktop={desktop} openLink={openWebLink} />
  </div> : <div className="card-content">{nameOf(node)}</div>
}

function connectionSpec(from,to,route,key){
  const edge={id:key,fromNode:from.id,toNode:to.id,toEnd:'arrow'}
  if(route!=='auto')edge.moyuRoute=route
  if(from.side)edge.fromSide=from.side
  if(to.side)edge.toSide=to.side
  if(from.offset!==undefined)edge.moyuFromOffset=from.offset
  if(to.offset!==undefined)edge.moyuToOffset=to.offset
  if(from.blockId)edge.moyuFromBlock=from.blockId
  return edge
}

function looseEnd(node,origin,point,route){
  const side=origin.side||boundaryPoint(node,point).side
  const a=(origin.blockId&&blockAnchor(node,origin.blockId,point,origin.side,origin.offset))||
    anchor(node,side,origin.offset)
  const [x,y,dx,dy]=a
  if(Math.hypot(x-point[0],y-point[1])<4)return null
  const forward=(point[0]-x)*dx+(point[1]-y)*dy
  return connectionPath(a,[...point,-dx,-dy],forward<8?'straight':route)
}

function CustomColor({ color, onApply }) {
  const [hex, setHex] = useState(color)
  const preview = colorOf(hex) || color
  return <form className="custom-color" onSubmit={event => {
    event.preventDefault()
    onApply(hex.toLowerCase())
  }}>
    <label>{t("取色器", "Color picker")}
      <input type="color" value={preview} onChange={event => setHex(event.target.value)} />
    </label>
    <label>HEX
      <input type="text" value={hex} pattern="#[0-9a-fA-F]{6}" required
        title={`${t("输入六位 HEX 颜色，例如 ", "Enter a six-digit hex color, e.g. ")}${defaultCardTone}`} spellCheck={false}
        onChange={event => setHex(event.target.value)} />
    </label>
    <button type="submit">{t("应用颜色", "Apply color")}</button>
  </form>
}

function ColorPicker({ value, defaultColor, onChange }) {
  const color = colorOf(value) ? value : ''
  const isCustom = color && !colors.includes(color)
  function choose(next) {
    if (color !== next) onChange(next || undefined)
  }
  return <div className="color-options">
    <span>{t("颜色", "Color")}</span>
    <div className="color-palette" role="group" aria-label={t("预设颜色", "Presets")}>
      {colors.map((option, index) => <button key={option} type="button" className="color-swatch"
        title={colorNames()[index]} aria-label={colorNames()[index]} aria-pressed={color === option}
        style={{ '--swatch': colorOf(option) || defaultColor }} onClick={() => choose(option)}>
        {color === option ? <Icon name="check" size={13} /> : !option && <span className="color-swatch-default" />}
      </button>)}
    </div>
    <details>
      <summary>{t("更多颜色", "More colors")}{isCustom && <span className="custom-color-current" title={color}
        aria-label={`${t("当前自定义颜色 ", "Current custom color ")}${color}`} style={{ backgroundColor: color }} />}</summary>
      <CustomColor key={color} color={colorOf(color) || defaultColor} onApply={choose} />
    </details>
  </div>
}

function storedProjects(projects) {
  return projects.map(({ root, name, board, currentFile, dirty, view }) =>
    ({ root, name, board, currentFile, dirty, view }))
}

function useNodeIndex(nodes) {
  return useMemo(()=>new Map(nodes.map(node=>[node.id,node])),[nodes])
}

function useRelated(edges,emphasis) {
  return useMemo(()=>{
    const ids=new Set()
    if(emphasis)for(const edge of edges){
      if(edge.fromNode===emphasis)ids.add(edge.toNode)
      if(edge.toNode===emphasis)ids.add(edge.fromNode)
    }
    return ids
  },[edges,emphasis])
}

function App({ cloudBoard, cloudSaved, onSnapshot }) {
  useLanguage()
  useShortcuts()
  const persist = onSnapshot ?? persistLocal
  const [board, setBoard] = useState(() => load(cloudBoard))
  const [canvasDrafts, setCanvasDrafts] = useState(loadCanvasDrafts)
  const { doc, title } = board
  const logic=doc.moyuDiagram==='logic'
  const [view, setView] = useState(() => recall(board.file?.path).view ?? initialView)
  const [selected, setSelected] = useState(null)
  const [space,setSpace]=useState(false)
  const prefs=useSettings()
  const simpleTools=!!desktop && prefs.simpleTools
  const pattern=prefs.boardPattern
  const [versions,showVersions]=useState(false)
  const typingCard=useRef(null)
  const [focusedCard,setFocusedCard]=useState(null)
  const picked=new Set(selected?.type==='many'?selected.ids:selected?.type==='node'?[selected.id]:[])
  const [editing, setEditing] = useState(null)
  const [newEdgeRoute, setNewEdgeRoute] = useState('auto')
  const [newTextCard, setNewTextCard] = useState(null)
  const [contextMenu, setContextMenu] = useState(null)
  const [mode, setMode] = useState('pointer')
  const [origin, setOrigin] = useState(null)
  const [aim, setAim] = useState(null)
  const [gesture, setGesture] = useState(null)
  const [notice, setNotice] = useState('')
  const [saveError, setSaveError] = useState(false)
  const [currentFile, setCurrentFile] = useState(board.file ?? null)
  const [savedBoard, setSavedBoard] = useState(() => board.dirty ? null : board)
  const [switchTo, setSwitchTo] = useState(null)
  const [choosingLogic,setChoosingLogic]=useState(false)
  const [busy, setBusy] = useState(false)
  const [workspaceVisible, setWorkspaceVisible] = useState(false)
  const [splitVisible, showSplit] = useState(false)

  const [topFolded,setTopFolded]=useState(()=>desktop && !!recall('@ui').topFolded)
  const [rightTarget,setRightTarget]=useState(false)
  const [ratio,setRatio]=useState(()=>recall('@ui').splitRatio ?? 50)
  function setSplitVisible(visible){
    showSplit(visible)
    setRightTarget(visible)
  }
  const [projectFolder, setProjectFolder] = useState(() => desktop ? window.canvasInitial?.workspaceFolder ?? null : null)
  const [parkedProjects, setParkedProjects] = useState(() => {
    const stored = desktop ? window.canvasInitial?.parkedProjects : null
    if (!Array.isArray(stored)) return []
    return stored.flatMap(project => {
      if (typeof project?.root !== 'string' || typeof project.name !== 'string' ||
          typeof project.board?.title !== 'string') return []
      try {
        const restored = { ...project.board, doc: parseCanvas(project.board.doc) }
        return [{ ...project, board: restored, savedBoard: project.dirty ? null : restored,
          past: [], future: [] }]
      } catch {
        return []
      }
    })
  })
  const [recentProjects, setRecentProjects] = useState(() => {
    const initial = desktop ? window.canvasInitial : null
    const history = Array.isArray(initial?.recentProjects) ? initial.recentProjects : []
    return [initial?.workspaceFolder, ...history].filter((entry, index, entries) =>
      typeof entry?.root === 'string' && typeof entry.name === 'string' &&
      entries.findIndex(item => item?.root === entry.root) === index
    ).slice(0, 20).map(({ root, name }) => ({ root, name }))
  })
  const [projectMenu, setProjectMenu] = useState(null)
  const compactHeader=!!(desktop&&(workspaceVisible||projectFolder||parkedProjects.length))
  const [aiTrigger,setAiTrigger]=useState(null)
  const [fileTree, setFileTree] = useState(null)
  const [outlineHost,setOutlineHost] = useState(null)
  const [sidebarView,setSidebarView] = useState('files')
  const [leftPath,setLeftPath]=useState(null)
  const [rightPath,setRightPath] = useState(null)
  const [draftSequence,setDraftSequence]=useState(0)
  const targetingRight=splitVisible&&rightTarget
  const targetPath=targetingRight?rightPath:workspaceVisible?leftPath:null
  const onBoard=!workspaceVisible&&!targetingRight
  const outlineVisible=sidebarView==='outline'
  function toggleOutline(){
    const hidden=document.querySelector('.mac-sidebar[aria-expanded="false"]')
    hidden?.click()
    setSidebarView(hidden||!outlineVisible?'outline':'files')
  }
  const [leftDocumentDirty, setLeftDocumentDirty] = useState(false)
  const [rightDocumentDirty, setRightDocumentDirty] = useState(false)
  const documentDirty = leftDocumentDirty || rightDocumentDirty
  const pendingFileAction = useRef(null)
  const startupFolder = useRef(desktop ? window.canvasInitial?.startupFolder : null)
  const cloudCurrent = cloudSaved?.doc === doc && cloudSaved?.title === title
  const dirty = board !== savedBoard && !cloudCurrent
  // Opening an old local draft must never publish it just because frock was
  // upgraded. Resume normal project writes on its first edit or explicit save.
  const [projectSession,setProjectSession]=useState(()=>({recovered:board.dirty?board:null}))
  const switching=useRef(false)
  const projectSave=useProjectAutosave({
    desktop,root:onSnapshot?null:projectFolder?.root,file:currentFile,board,dirty,session:projectSession,
    busy,delay:prefs.saveDelay,
    onSaved(snapshot,result){
      const {file,filename,folder}=result
      const name=fileTitle(filename)
      // A name collision on first save can change the assigned filename.
      const rename=value=>value.title===name?value:{...value,title:name}
      const saved=rename(snapshot)
      setBoard(current=>current===snapshot?saved:rename(current))
      setSavedBoard(saved)
      setCurrentFile(file)
      if(projectSession.recovered)setProjectSession({})
      if(!currentFile){
        setPast(history=>history.map(rename))
        setFuture(history=>history.map(rename))
        if(folder?.root===projectFolder.root)setProjectFolder(folder)
      }
      setCanvasDrafts(list=>list.some(item=>item.file?.path===file.path)?
        list.filter(item=>item.file?.path!==file.path):list)
      refreshInlineCanvas(file,snapshot.doc)
    }
  })
  const [writing, setWriting] = useState(null)
  const [past, setPast] = useState([])
  const [future, setFuture] = useState([])
  const stage = useRef(null)
  const file = useRef(null)
  const fileActions = useRef(null)
  const folderWorkspace = useRef(null)
  const rightDocument = useRef(null)
  const contextMenuElement = useRef(null)
  const pointer = useRef(null)
  const initialDoc = useRef(doc)
  const initialLogic = useRef(logic)

  function commit(next, nextTitle = title) {
    setPast(previous => [...previous.slice(-49), board])
    setFuture([])
    setBoard({ doc: next, title: nextTitle })
  }

  function fit(nodes = canvasExtents(doc)) {
    setView(fittedView(stage.current, nodes))
  }

  function fitDrawing(next){
    const nodes=drawingNodes(next)
    if(logic)setView(fitLogic(nodes,stage.current.clientWidth,stage.current.clientHeight))
    else fit(nodes)
  }

  function history(back) {
    const source = back ? past : future
    if (!source.length) return
    typingCard.current=null
    if(isDrawing(back?doc:source.at(-1).doc))fitDrawing(source.at(-1).doc)
    setBoard(source.at(-1))
    setSelected(null)
    setFocusedCard(null)
    setEditing(null)
    setWriting(null)
    setNewTextCard(null)
    setContextMenu(null)
    setOrigin(null)
    if (back) {
      setPast(source.slice(0, -1))
      setFuture(previous => [...previous, board])
    } else {
      setFuture(source.slice(0, -1))
      setPast(previous => [...previous, board])
    }
  }

  useCanvasHistory(stage,history)
  const drawingDialog=useRef(null),drawTarget=useRef(null)
  // A split preview can request the editor. Open only after its own document is mounted.
  useLayoutEffect(()=>{
    if(drawTarget.current===doc&&!workspaceVisible)drawingDialog.current?.open()
    drawTarget.current=null
  },[doc,workspaceVisible,busy])

  function addDrawing(next,expected) {
    if(expected!==doc||workspaceVisible||busy||switchTo||pointer.current||pendingFileAction.current)return false
    typingCard.current=null
    changeMode('pointer')
    setSelected(null)
    setContextMenu(null)
    setFocusedCard(null)
    setEditing(null)
    setWriting(null)
    setNewTextCard(null)
    setRightTarget(false)
    commit(next)
    fitDrawing(next)
    return true
  }

  function applyAiPlan(plan, expected) {
    if (!onBoard || busy || pointer.current || expected !== doc) return null
    const result = applyPlan(doc, plan, plan.spacing)
    if (!result.added.nodes.length) return null
    typingCard.current = null
    commit(result.doc)
    setSelected(null)
    fit(result.doc.nodes)
    return result.doc
  }

  function undoAiPlan(before, after) {
    if (!onBoard || busy || pointer.current || doc !== after || past.at(-1)?.doc !== before) return false
    history(true)
    return true
  }

  const initialFilePath=useRef(board.file?.path)
  useLayoutEffect(() => {
    if (recall(initialFilePath.current).view) return
    const surface=stage.current
    if(initialLogic.current&&surface.clientWidth&&surface.clientHeight){
      setView(fitLogic(initialDoc.current.nodes,surface.clientWidth,surface.clientHeight))
      return
    }
    const frame = requestAnimationFrame(() => setView(fittedView(stage.current, canvasExtents(initialDoc.current))))
    return () => cancelAnimationFrame(frame)
  }, [])

  useLayoutEffect(() => {
    if (view !== initialView) remember(currentFile?.path, {view})
  }, [view,currentFile?.path])

  function changeMode(next) {
    setMode(next)
    setOrigin(null)
    setAim(null)
  }

  function selectBoard(){
    setContextMenu(null)
    changeMode('pointer')
    setSelected(selectionFor(doc.nodes.map(node=>node.id)))
  }

  useEffect(()=>{
    if(workspaceVisible||logic)return
    return bindRegion(stage.current,()=>{
      if(pointer.current)return false
      selectBoard()
      return true
    })
  })

  function cancelGesture() {
    const drag = pointer.current
    pointer.current = null
    setGesture(null)
    if (drag.kind === 'pan') setView(drag.view)
    if (drag.kind === 'wire') {setOrigin(null);setAim(null)}
    if (stage.current.hasPointerCapture(drag.pointerId)) stage.current.releasePointerCapture(drag.pointerId)
  }

  function replaceBoard(next, linkedFile = null, isDraft = false, fresh = false) {
    setProjectSession({recovered:isDraft&&!fresh?next:null})
    if (!linkedFile) setDraftSequence(n=>n+1)
    typingCard.current=null
    setFocusedCard(null)
    setSpace(false)
    if(pointer.current)cancelGesture()
    setBoard(next)
    setSavedBoard(isDraft ? null : next)
    setCurrentFile(linkedFile)
    setPast([])
    setFuture([])
    setSelected(null)
    setEditing(null)
    setWriting(null)
    setNewTextCard(null)
    setContextMenu(null)
    changeMode('pointer')
    const surface=stage.current
    setView(recall(linkedFile?.path).view ?? (next.doc.moyuDiagram==='logic'?
      fitLogic(next.doc.nodes,surface.clientWidth,surface.clientHeight):fittedView(surface,canvasExtents(next.doc))))
  }

  function switchWorkspaceBoard(next, linkedFile) {
    setWorkspaceVisible(false)
    const path = linkedFile?.path
    const currentPath = currentFile?.path
    if (path === currentPath && dirty) return doc
    const draft = canvasDrafts.find(item => item.file?.path === path)
    setCanvasDrafts(previous => {
      const remaining = previous.filter(item => item.file?.path !== path && item.file?.path !== currentPath)
      return dirty ? [...remaining, { title, doc, file: currentFile }] : remaining
    })
    if (draft) replaceBoard({ title: draft.title, doc: draft.doc }, draft.file, true)
    else replaceBoard(next, linkedFile)
    return draft?.doc ?? next.doc
  }

  function focusCalendarTask(source, nodeId) {
    const node = source.nodes.find(item => item.id === nodeId)
    setWorkspaceVisible(false)
    if (!node) {
      setNotice(t("这张任务卡片已找不到。", "This task card is no longer available."))
      return
    }
    changeMode('pointer')
    setSelected({ type: 'node', id: node.id })
    fit([node])
  }

  function openBoard(raw, filename, linkedFile, fromTree = false, nodeId, draw = false) {
    try {
      const next = { doc: parseCanvas(raw), title: fileTitle(filename) }
      if (fromTree) {
        const opened = switchWorkspaceBoard(next, linkedFile)
        if (nodeId) focusCalendarTask(opened, nodeId)
        if (draw) drawTarget.current=opened
      }
      else replaceBoard(next, linkedFile)
    } catch (error) {
      setNotice(`${t("无法打开白板。 ", "Could not open the board. ")}${error.message}`)
    }
  }

  function sendFileAction(request, payload) {
    pendingFileAction.current = request
    setBusy(true)
    try {
      desktop.postMessage(JSON.stringify({ action: request.action, ...payload }))
    } catch {
      pendingFileAction.current = null
      setBusy(false)
      setNotice(t("无法与桌面文件服务通信", "Cannot reach the desktop file service"))
    }
  }

  const flushProject=projectSave.flush
  // Repeat after every batch. The second pane may have changed while the
  // first was writing. A clean project returns null and switches immediately.
  const flushAll=useCallback(function drain(force=false) {
    const jobs=[flushProject(force),flushCanvases(),folderWorkspace.current?.prepareClose(),
      rightDocument.current?.prepareClose()].filter(Boolean)
    if(!jobs.length)return null
    return Promise.all(jobs).then(results=>results.every(Boolean)&&(drain()??true),()=>false)
  },[flushProject])

  // Finish the current revision before the desktop host changes its root.
  // A failed write keeps both the editor and the local recovery copy intact.
  function afterProjectWrites(proceed,force=false) {
    if(switching.current||pendingFileAction.current)return
    const job=flushAll(force)
    if(!job)return proceed()
    switching.current=true
    setBusy(true)
    job.then(ok=>{
      if(ok)proceed()
    }).finally(()=>{
      switching.current=false
      if(!pendingFileAction.current)setBusy(false)
    })
  }

  function performSwitch(action) {
    if(action==='blank'&&projectFolder)action={logicMode:'board'}
    if(action?.logicMode){
      const {template,logicMode:mode}=action
      const name=mode==='board'?t("未命名白板", "Untitled board"):template==='halfAdder'?t("半加器", "Half adder"):t("未命名电路图", "Untitled circuit")
      setWorkspaceVisible(false)
      replaceBoard({doc:newDiagram({mode,template}),title:name},null,true,true)
      return
    }
    if (desktop) {
      if (action === 'blank'||action==='elsewhere') sendFileAction({ action: 'new' }, { filename: t("未命名白板.canvas", "Untitled board.canvas") })
      else if (action?.closeRoot && !action.folder) sendFileAction({ action: 'workspaceClose' }, {})
      else sendFileAction({ action: action === 'new' ? 'workspaceCreate' : 'workspaceChoose',
        closeRoot: action?.closeRoot }, typeof action === 'object' ? { folder: action.folder } : {})
    } else if (action === 'open') {
      file.current.click()
    } else {
      replaceBoard({ doc: { nodes: [], edges: [] }, title: t("未命名白板", "Untitled board") })
    }
  }

  function requestSwitch(action) {
    if (pendingFileAction.current || switching.current) return
    const parking = projectFolder && !action?.closeRoot && (action === 'new' || action === 'open' || action?.folder)
    if (dirty && !parking && (!projectSave.enabled || projectSave.recovered))setSwitchTo(action)
    else afterProjectWrites(()=>performSwitch(action))
  }

  function persistBoard(snapshot) {
    persist({ ...snapshot, recentProjects, parkedProjects: storedProjects(parkedProjects) })
  }

  function closeProject(root) {
    if (switching.current || pendingFileAction.current) return
    if (root !== projectFolder?.root) {
      const project = parkedProjects.find(entry => entry.root === root)
      if (project?.dirty && !window.confirm(`${t("关闭「", "Close “")}${project.name}${t("」并放弃未保存的更改？", "” and discard unsaved changes?")}`)) return
      setParkedProjects(previous => previous.filter(entry => entry.root !== root))
      return
    }
    const next = parkedProjects.at(-1)
    requestSwitch({ closeRoot: root, folder: next?.root })
  }

  function openProjectFolder(folder) {
    if (folder.root !== projectFolder?.root) setSplitVisible(false)
    setProjectFolder(folder)
    const { root, name } = folder
    setRecentProjects(previous => [{ root, name }, ...previous.filter(entry => entry.root !== root)].slice(0, 20))
  }

  function renameCurrentFile(oldPath, newPath) {
    const separator = oldPath.includes('\\') && window.frockDesktop ? '\\' : '/'
    const renamedPath = path => path === oldPath || path.startsWith(oldPath + separator)
      ? newPath + path.slice(oldPath.length)
      : path
    setCanvasDrafts(previous => previous.map(draft => {
      if (!draft.file) return draft
      const path = renamedPath(draft.file.path)
      return path === draft.file.path ? draft : {
        ...draft, title: fileTitle(path.split(/[\\/]/).at(-1)), file: { ...draft.file, path },
      }
    }))
    if (!currentFile) return
    const path = currentFile.path
    const nextPath = renamedPath(path)
    if (nextPath === path) return
    setProjectSession(previous=>({...previous}))
    setCurrentFile({ ...currentFile, path: nextPath })
    const nextTitle = fileTitle(nextPath.split(/[\\/]/).at(-1))
    if (nextTitle === title) return
    const snapshots = new Map()
    function rename(snapshot) {
      if (!snapshot || snapshot.title === nextTitle) return snapshot
      if (!snapshots.has(snapshot)) snapshots.set(snapshot, { ...snapshot, title: nextTitle })
      return snapshots.get(snapshot)
    }
    setBoard(rename)
    setSavedBoard(rename)
    setPast(history => history.map(rename))
    setFuture(history => history.map(rename))
  }

  function save(asCopy = false, nextAction = null) {
    if(projectSave.enabled&&!asCopy){
      if(nextAction)afterProjectWrites(()=>performSwitch(nextAction),true)
      else projectSave.flush(true)
      return
    }
    if(asCopy&&projectSave.saving)return
    const raw = JSON.stringify(doc, null, 2) + '\n'
    const filename = `${title.replace(/[\\/:*?"<>|]/g, '_')}${logic?'.logic':''}.canvas`
    if (desktop) {
      const action = asCopy ? 'saveAs' : 'save'
      sendFileAction({ action, board, nextAction }, { raw, filename, file: currentFile })
      return
    }
    const url = URL.createObjectURL(new Blob([raw], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = filename
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    setSavedBoard(board)
    setNotice(t("已发起白板下载", "Board download started"))
    if (nextAction) performSwitch(nextAction)
  }

  useLayoutEffect(() => {
    function receive({ detail }) {
      if (detail.action === 'workspaceSaveInlineCanvas' && detail.file?.path === currentFile?.path && detail.file && !dirty && !projectSave.saving) {
        const updated = {title,doc:parseCanvas(detail.raw)}
        setBoard(updated)
        setSavedBoard(updated)
        setCurrentFile(detail.file)
        setPast([])
        setFuture([])
        return
      }
      if (detail.action === 'workspaceLaunch') {
        if (switching.current || switchTo || pendingFileAction.current) {
          setNotice(t("请先处理当前编辑或文件操作，再打开云端项目。", "Finish editing or wait for the file operation before opening a cloud project."))
        } else if (detail.folder !== projectFolder?.root) {
          requestSwitch({ folder: detail.folder })
        }
        return
      }
      if (detail.action === 'store') {
        setSaveError(Boolean(detail.error))
        if (detail.error) setNotice(detail.error)
        return
      }
      if (detail.action === 'androidOpened') {
        setNotice(detail.message)
        return
      }
      if (detail.action === 'openLink') {
        if (detail.error) setNotice(detail.error)
        return
      }
      const pending = pendingFileAction.current
      if (detail.action !== pending?.action) return
      pendingFileAction.current = null
      setBusy(false)
      if (detail.error) {
        setNotice(detail.error)
        return
      }
      if (detail.cancelled) return
      if (detail.action === 'workspaceClose') {
        setProjectFolder(null)
        setSplitVisible(false)
        setWorkspaceVisible(false)
        replaceBoard({ doc: { nodes: [], edges: [] }, title: t("未命名白板", "Untitled board") })
      } else if (detail.action === 'workspaceCreate' || detail.action === 'workspaceChoose') {
        if (detail.folder.root === projectFolder?.root) return
        const restored = parkedProjects.find(project => project.root === detail.folder.root)
        setParkedProjects(previous => {
          const remaining = previous.filter(project => project.root !== detail.folder.root)
          if (!projectFolder || pending.closeRoot) return remaining
          return [...remaining, { root: projectFolder.root, name: projectFolder.name,
            board, savedBoard, currentFile, dirty, past, future, view }]
        })
        openProjectFolder(detail.folder)
        setWorkspaceVisible(false)
        setNotice(detail.action === 'workspaceCreate' ? t("项目和画布已创建", "Project and canvas created") : t("项目文件夹已打开", "Opened project folder"))
        if (restored) {
          replaceBoard(restored.board, restored.currentFile, restored.dirty)
          setSavedBoard(restored.savedBoard)
          setPast(restored.past)
          setFuture(restored.future)
          if (restored.view) setView(restored.view)
        } else {
          replaceBoard({ doc: { nodes: [], edges: [] }, title: detail.folder.name })
          if (detail.raw) openBoard(detail.raw, detail.filename, detail.file)
        }
      } else if (detail.action === 'open' || detail.action === 'workspaceCanvas') {
        if (detail.folder) openProjectFolder(detail.folder)
        openBoard(detail.raw, detail.filename, detail.file, detail.action === 'workspaceCanvas', pending.nodeId, pending.draw)
      } else if (detail.action === 'new') {
        if (detail.folder) openProjectFolder(detail.folder)
        replaceBoard({ doc: { nodes: [], edges: [] }, title: fileTitle(detail.filename) }, detail.file)
        setNotice(t("白板文件已创建", "Board created"))
      } else {
        // Update the current snapshot and matching history entries to the file name.
        const rename = snapshot => ({ ...snapshot, title: fileTitle(detail.filename) })
        const saved = rename(pending.board)
        refreshInlineCanvas(detail.file,saved.doc)
        setBoard(current => current === pending.board ? saved : rename(current))
        if (!currentFile || detail.file.path !== currentFile.path) {
          setPast(history => history.map(rename))
          setFuture(history => history.map(rename))
        }
        setSavedBoard(saved)
        setProjectSession({})
        setCurrentFile(detail.file)
        setCanvasDrafts(previous => previous.filter(draft => draft.file?.path !== detail.file.path))
        if (detail.folder) openProjectFolder(detail.folder)
        setNotice(logic?t("逻辑图已保存", "Diagram saved"):t("白板文件已保存", "Board saved"))
        if (pending.nextAction) performSwitch(pending.nextAction)
      }
    }
    window.addEventListener('canvas-result', receive)
    if (startupFolder.current) {
      const folder = startupFolder.current
      startupFolder.current = null
      receive({ detail: { action: 'workspaceLaunch', folder } })
    }
    return () => window.removeEventListener('canvas-result', receive)
  })

  useEffect(() => {
    persist({ doc: board.doc, title: board.title, file: currentFile, dirty, drafts: canvasDrafts,
      recentProjects, parkedProjects: storedProjects(parkedProjects) })
  }, [board, currentFile, dirty, canvasDrafts, projectFolder, recentProjects, parkedProjects, persist])

  useLayoutEffect(() => {
    if (!desktop) return
    let waiting=false
    function prepareClose(event) {
      if(waiting||switching.current||pendingFileAction.current){event.preventDefault();return}
      // Card titles, edge labels and the board name commit their input on blur.
      const field=document.activeElement
      if(field?.matches('.board-name,.stage input,.stage textarea,.stage [contenteditable=true]'))
        flushSync(()=>field.blur())
      const job=flushAll()
      if(!job)return
      event.preventDefault()
      waiting=true
      job.then(ok=>{
        waiting=false
        desktop.postMessage(JSON.stringify({action:ok?'markdownCloseReady':'markdownCloseBlocked'}))
      })
    }
    window.addEventListener('frock-prepare-close', prepareClose)
    return () => window.removeEventListener('frock-prepare-close', prepareClose)
  }, [flushAll])

  useEffect(() => {
    if (desktop) document.title = projectFolder ? `${projectFolder.name} · frock` : 'frock'
  }, [projectFolder])

  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(''), 4200)
    return () => clearTimeout(timer)
  }, [notice])

  function zoom(factor, x = stage.current.clientWidth / 2, y = stage.current.clientHeight / 2) {
    setView(old=>zoomFrom(old,old.k*factor,x,y))
  }

  useEffect(()=>{
    const surface=stage.current
    let pinch
    function wheel(event){
      if(event.target.closest('textarea,.context-menu,.board-float,.finder-panel,select,input'))return
      const content=event.target.closest('.block-caption,.web-preview-content,.markdown-card-stack')
      const modified=event.ctrlKey||event.metaKey||settings().wheel==="zoom"&&!event.shiftKey
      if(content&&!modified&&!surface.matches('.mode-hand,.space-pan')&&
         (event.deltaY<0&&content.scrollTop>0||event.deltaY>0&&content.scrollTop+content.clientHeight<content.scrollHeight-1))return
      event.preventDefault()
      if(pointer.current||pinch)return
      const unit=event.deltaMode===1?16:event.deltaMode===2?surface.clientHeight:1
      if(modified){
        const box=surface.getBoundingClientRect()
        const step=Math.max(-.45,Math.min(.45,-event.deltaY*unit*settings().speed*(event.ctrlKey?.009:.004)))
        zoom(Math.exp(step),event.clientX-box.left,event.clientY-box.top)
      }else{
        const swap=event.shiftKey&&!event.deltaX
        const dx=(swap?event.deltaY:event.deltaX)*unit,dy=swap?0:event.deltaY*unit
        setView(v=>({...v,x:v.x-dx,y:v.y-dy}))
      }
    }
    function gesture(event){
      event.preventDefault()
      if(event.type==='gestureend'){pinch=null;return}
      if(pointer.current||!Number.isFinite(event.scale)||event.scale<=0)return
      if(event.type==='gesturestart'||!pinch){
        const box=surface.getBoundingClientRect()
        const x=event.clientX-box.left,y=event.clientY-box.top
        pinch={scale:event.scale,x:x>0&&x<box.width?x:box.width/2,y:y>0&&y<box.height?y:box.height/2}
      }else{
        zoom(event.scale/pinch.scale,pinch.x,pinch.y)
        pinch.scale=event.scale
      }
    }
    function release(e){
      if(e.type==='blur'||e.code==='Space')setSpace(false)
      if(e.type==='blur'){
        pinch=null
        if(pointer.current)cancelGesture()
      }
    }
    const names=['gesturestart','gesturechange','gestureend']
    surface.addEventListener('wheel',wheel,{passive:false})
    for(const name of names)surface.addEventListener(name,gesture,{passive:false})
    window.addEventListener('blur',release)
    window.addEventListener('keyup',release)
    return ()=>{
      surface.removeEventListener('wheel',wheel)
      for(const name of names)surface.removeEventListener(name,gesture)
      window.removeEventListener('blur',release)
      window.removeEventListener('keyup',release)
    }
  },[])

  function openCardView(node, focus=false) {
    const {clientWidth:w, clientHeight:h}=stage.current
    const rail=railWidth(w,h)
    return readingView(frameView(w,h,[node],focus),node,w,h,rail,rail?86:124)
  }

  function focusPicked(){
    const items=doc.nodes.filter(n=>picked.has(n.id))
    if(items.length===1)setView(openCardView(items[0],true))
    else if(items.length)setView(fittedView(stage.current,items,true))
    else fit()
  }
  function duplicate(){
    if(!picked.size)return
    const result=copySelection(doc,picked,Math.max(20,Math.round(30/view.k)))
    commit(result.doc)
    setSelected(result.selected)
    changeMode('pointer')
    setContextMenu(null)
  }
  function organize(action){
    const nodes=action==='flow'?arrangeFlow(doc.nodes,doc.edges,picked):arrange(doc.nodes,picked,action)
    if(nodes===doc.nodes)return
    commit({...doc,nodes})
    const items=nodes.filter(n=>picked.has(n.id))
    const el=stage.current
    if(items.some(n=>n.x*view.k+view.x<0||(n.x+n.width)*view.k+view.x>el.clientWidth||
      n.y*view.k+view.y<100||(n.y+n.height)*view.k+view.y>el.clientHeight-60))setView(fittedView(el,items,true))
  }
  function draftCard(node,text){
    const next=withNode(node.id,{text,moyuPositionedText:undefined})
    if(typingCard.current!==node.id){
      typingCard.current=node.id
      commit(next)
    }else setBoard({doc:next,title})
  }

  function groupSelection(){
    const items=doc.nodes.filter(n=>picked.has(n.id))
    if(items.length<2||items.some(n=>n.type==='group'))return
    add('group',null,groupBounds(items))
  }

  function extendCard(node){
    add('text',{x:node.x+node.width+214,y:node.y+node.height/2},null,{id:node.id})
  }

  function add(type, point, bounds, from) {
    setContextMenu(null)
    const width = type === 'group' ? 360 : 240
    const height = type === 'group' ? 260 : 164
    const center = point ?? {
      x: (stage.current.clientWidth / 2 - view.x) / view.k,
      y: (stage.current.clientHeight / 2 - view.y) / view.k,
    }
    const node = {
      id: id(), type, x: Math.round(center.x - width / 2), y: Math.round(center.y - height / 2),
      width, height, ...bounds, ...(type === 'text' ? { text: '', moyuTitle: '' } : { label: t("新分组", "New group"), color: '4' }),
    }
    if(type==='text'){
      if(!point||from)Object.assign(node,freeCardPosition(doc.nodes,node))
      const w=stage.current.clientWidth,h=stage.current.clientHeight
      const k=Math.max(.85,view.k)
      const at=zoomFrom(view,k,w/2,h/2)
      const rail=railWidth(w,h)
      if(width*k>w-rail-32||(height+34)*k>h-148)setView(frameView(w,h,[node]))
      else{
        at.x=Math.max(rail+16-node.x*k,Math.min(at.x,w-16-(node.x+width)*k))
        at.y=Math.max(76-(node.y-34)*k,Math.min(at.y,h-72-(node.y+height)*k))
        if(at.k!==view.k||Math.abs(at.x-view.x)>.01||Math.abs(at.y-view.y)>.01)setView(at)
      }
    }
    const edges=from?[...doc.edges,connectionSpec(from,{id:node.id},newEdgeRoute,id())]:doc.edges
    commit({ ...doc, edges, nodes: type === 'group' ? [node, ...doc.nodes] : [...doc.nodes, node] })
    if(type==='group'&&bounds&&!point)setView(fittedView(stage.current,[node],true))
    setSelected({ type: 'node', id: node.id })
    if (type === 'text') setNewTextCard(node.id)
    setEditing(type === 'group' ? node.id : null)
    changeMode('pointer')
  }

  function withNode(nodeId, values) {
    return { ...doc, nodes: doc.nodes.map(node => node.id === nodeId ? { ...node, ...values } : node) }
  }

  function updateNode(nodeId, values) {
    commit(withNode(nodeId, values))
  }

  function updateMarkdownLinks(nodeId, links) {
    updateNode(nodeId, {
      moyuMarkdownLinks: links.length ? links : undefined,
      moyuMarkdown: undefined,
      moyuMarkdownSize: undefined,
      moyuMarkdownHeight: undefined,
    })
  }

  function openContextMenu(event, target) {
    if(event.defaultPrevented||event.target.closest('input,textarea,select'))return
    event.preventDefault()
    event.stopPropagation()
    if(pointer.current)cancelGesture()
    // Retain the batch when right-clicking any member of a multi-selection.
    const subject=target.type==='node'&&selected?.type==='many'&&picked.has(target.id)?selected:target
    const box=stage.current.getBoundingClientRect()
    const {clientX,clientY}=event
    changeMode('pointer')
    setSelected(subject.type==='blank'?null:subject)
    setContextMenu({type:'quick',subject,at:{x:clientX,y:clientY},point:canvasPoint(event),
      x:clientX-box.left,y:clientY-box.top})
  }

  function showMenu(event,target){
    if (pointer.current) cancelGesture()
    const box = stage.current.getBoundingClientRect()
    setSelected(target.type==='blank'?null:target)
    changeMode('pointer')
    setContextMenu({ ...target, x: event.clientX - box.left, y: event.clientY - box.top,
      point:target.type==='blank'?canvasPoint(event):undefined })
  }

  useLayoutEffect(() => {
    const popup = contextMenuElement.current
    const surface = stage.current
    if (!contextMenu || !popup) return
    function placeMenu() {
      const inset = 4
      popup.style.left = `${Math.max(inset, Math.min(contextMenu.x, surface.clientWidth - popup.offsetWidth - inset))}px`
      popup.style.top = `${Math.max(inset, Math.min(contextMenu.y, surface.clientHeight - popup.offsetHeight - inset))}px`
    }
    placeMenu()
    const observer = new ResizeObserver(placeMenu)
    observer.observe(surface)
    observer.observe(popup)
    return () => observer.disconnect()
  }, [contextMenu])

  function setCompletionTime(node, value) {
    const task = node.moyuTask
    if ((task?.completedAt || '') === value) return
    updateNode(node.id, {
      moyuTask: {
        ...task,
        completedAt: value || undefined,
        timeCollapsed: value && task?.completedAt ? task.timeCollapsed : undefined,
      },
    })
  }

  function connect(nodeId, side) {
    if (origin?.blockId && origin.id === nodeId) return
    if (!origin || origin.id === nodeId) {
      setOrigin({ id: nodeId, side })
      return
    }
    addConnection(origin, { id: nodeId, side })
  }

  function addConnection(from, to) {
    const edge=connectionSpec(from,to,newEdgeRoute,id())
    commit({ ...doc, edges: [...doc.edges, edge] })
    setSelected({ type: 'edge', id: edge.id })
    setOrigin(null)
    setAim(null)
  }

  function chooseRoute(edge,route){
    if(route===edgeRoute(edge)&&!edge.moyuBend)return
    updateEdge(edge.id,route==='auto'?{moyuRoute:undefined,moyuBend:undefined}:{moyuRoute:route})
  }

  function withEdge(edgeId, values) {
    return { ...doc, edges: doc.edges.map(edge => edge.id === edgeId ? { ...edge, ...values } : edge) }
  }

  function updateEdge(edgeId, values) {
    commit(withEdge(edgeId, values))
  }

  function remove(target = selected) {
    if (!target) return
    if(target.type==='many'){
      const ids=new Set(target.ids)
      commit({...doc,nodes:doc.nodes.filter(n=>!ids.has(n.id)),
        edges:doc.edges.filter(e=>!ids.has(e.fromNode)&&!ids.has(e.toNode))})
      setSelected(null)
      setOrigin(null)
      setContextMenu(null)
      return
    }
    if (target.type === 'block') {
      commit({ ...doc,
        nodes: doc.nodes.map(node => node.id === target.id ? {
          ...node, moyuBlocks: cardBlocks(node).filter(block => block.id !== target.blockId),
        } : node),
        edges: doc.edges.filter(edge => edge.fromNode !== target.id || edge.moyuFromBlock !== target.blockId),
      })
      setSelected(null)
      setOrigin(null)
      setContextMenu(null)
      return
    }
    const nodeId = target.type === 'node' ? target.id : null
    commit({
      ...doc,
      nodes: doc.nodes.filter(node => node.id !== nodeId),
      edges: doc.edges.filter(edge => target.type === 'edge' ? edge.id !== target.id :
        edge.fromNode !== nodeId && edge.toNode !== nodeId),
    })
    setSelected(null)
    setOrigin(null)
    setContextMenu(null)
  }

  function startGesture(event){
    if(event.target.closest('.diagram-ai-dialog,.diagram-ai-button'))return
    if(event.ctrlKey&&event.button===0){
      event.stopPropagation()
      return
    }
    if(pointer.current||event.target.closest('.controls')||event.button>1)return
    const pan=mode==='hand'||space||event.button===1
    const card=event.target.closest('[data-node-id]')
    const node=card&&byId.get(card.dataset.nodeId)
    if(!event.target.closest('button,input,textarea,a,.card-text-editor,.card-content,[contenteditable]')){
      stage.current.dataset.pointerFocus='true'
      stage.current.focus({preventScroll:true})
    }
    const start={pointerId:event.pointerId,view,startX:event.clientX,startY:event.clientY}
    if(pan){
      event.preventDefault()
      event.stopPropagation()
      pointer.current={...start,kind:'pan'}
      stage.current.setPointerCapture(event.pointerId)
      return
    }
    if(mode==='frame'){beginFrame(event);return}
    if((mode==='link'||precise)&&!event.target.closest('.task-time-toggle')){
      const hit=connectionAt(event,null)
      if(!origin&&!hit.target)return
      event.preventDefault()
      event.stopPropagation()
      document.activeElement?.blur()
      const blockId=event.target.closest('[data-wire-block]')?.dataset.wireBlock
      const from=origin||(blockId?{id:node.id,blockId}:hit.target)
      pointer.current={...start,kind:'wire',from,armed:!!origin}
      stage.current.setPointerCapture(event.pointerId)
      setSelected(null)
      setOrigin(from)
      setAim(null)
      return
    }
    if(precise||!['marquee','pointer'].includes(mode)||event.target.closest('input,textarea'))return
    if(event.shiftKey&&node&&mode==='pointer'&&!event.target.closest('.card-text-editor:focus-within')){
      event.preventDefault()
      event.stopPropagation()
      document.activeElement?.blur()
      const next=new Set(picked)
      if(next.has(node.id))next.delete(node.id)
      else next.add(node.id)
      setSelected(selectionFor(next))
      return
    }
    if(mode==='marquee'||(event.shiftKey&&!node)){
      event.preventDefault()
      event.stopPropagation()
      document.activeElement?.blur()
      const [x,y]=canvasPoint(event)
      pointer.current={...start,kind:'marquee',start:{x,y},include:event.shiftKey?[...picked]:[]}
      stage.current.setPointerCapture(event.pointerId)
      return
    }
    if(node&&selected?.type==='many'&&picked.has(node.id)){
      event.preventDefault()
      event.stopPropagation()
      const ids=movingIds(doc.nodes,picked)
      pointer.current={...start,node,kind:'move',groupChildren:doc.nodes.filter(n=>n.id!==node.id&&ids.has(n.id))}
      stage.current.setPointerCapture(event.pointerId)
    }
  }

  function beginFrame(event) {
    if (mode !== 'frame' || event.button !== 0 || pointer.current || event.target.closest('.controls')) return
    event.preventDefault()
    event.stopPropagation()
    const [x, y] = canvasPoint(event)
    pointer.current = {
      kind: 'frame', pointerId: event.pointerId, view,
      startX: event.clientX, startY: event.clientY, start: { x: Math.round(x), y: Math.round(y) },
    }
    stage.current.setPointerCapture(event.pointerId)
    setSelected(null)
  }

  function addBlock(node) {
    const [x, y] = [(contextMenu.x - view.x) / view.k, (contextMenu.y - view.y) / view.k]
    const size = blockBounds(node, { x: 0, y: 0 }).width
    const bounds = blockBounds(node, { x: x - node.x - size / 2, y: y - node.y - size / 2 })
    const block = { id: id(), x: bounds.x, y: bounds.y }
    updateNode(node.id, { moyuBlocks: [...cardBlocks(node), block] })
    setSelected({ type: 'block', id: node.id, blockId: block.id })
    setContextMenu(null)
  }

  function beginBlock(event, node, block, resize = null) {
    if (event.button !== 0 || pointer.current) return
    event.stopPropagation()
    if (mode !== 'pointer' || precise) return
    if (resize) event.preventDefault()
    setSelected({ type: 'block', id: node.id, blockId: block.id })
    pointer.current = { kind: 'block', node, block, resize, view, pointerId: event.pointerId,
      startX: event.clientX, startY: event.clientY }
  }

  function startBlockArrow(event, node, block, fromBorder = false) {
    event.stopPropagation()
    const point = fromBorder?canvasPoint(event):null
    const bounds = blockBounds(node, block)
    const endpoint = fromBorder ? boundaryPoint({
      ...bounds, x: node.x + bounds.x, y: node.y + bounds.y,
    }, point) : null
    setOrigin({ id: node.id, blockId: block.id, side: endpoint?.side, offset: endpoint?.offset })
    setAim(point?{ point, target: null }:null)
  }

  function begin(event, node, resize = null) {
    if (pointer.current || (event.button !== 0 && event.button !== 1)) return
    if (precise && event.button === 0) return
    // The whole text area belongs to text selection. Drag from the title or padding.
    if(!resize&&event.target.closest('.card-text-editor'))return
    if (event.target.closest('textarea, .port, .edge-hit, .edge-label')) return
    if (resize && event.button !== 0) return
    if (!node && event.target.closest('.canvas-node')) return
    event.stopPropagation()
    const grip = event.target.closest('.card-grip')
    const kind = resize ? 'resize' : !node || event.button === 1 || (mode === 'hand' && !grip) ? 'pan' : 'move'
    if (resize) {
      event.preventDefault()
      document.activeElement?.closest('.card-text-editor')?.querySelector('[contenteditable="true"]')?.blur()
    }
    if (kind !== 'pan') setSelected({ type: 'node', id: node.id })
    else if (event.button === 0 && mode !== 'hand') {
      setSelected(null)
      setOrigin(null)
    }
    const groupChildren = kind === 'move' && node.type === 'group' ? doc.nodes.filter(other =>
      other.id !== node.id && other.x >= node.x && other.y >= node.y &&
      other.x + other.width <= node.x + node.width && other.y + other.height <= node.y + node.height) : []
    pointer.current = {
      kind, node, resize, groupChildren, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, view,
    }
  }

  function editLabel(edge,x,y){
    setSelected({type:'edge',id:edge.id})
    setContextMenu({type:'label',id:edge.id,x:x-103,y:y-21})
  }

  function beginEdgeDrag(event, edge) {
    if (event.button !== 0 || mode !== 'pointer' || precise || pointer.current) return
    event.stopPropagation()
    setSelected({ type: 'edge', id: edge.id })
    if (edgeRoute(edge) === 'straight') return
    pointer.current = {
      kind: 'edge', edgeId: edge.id, bend: edgeBend(edge), pointerId: event.pointerId,
      startX: event.clientX, startY: event.clientY, view,
    }
  }

  function canvasPoint(event) {
    const { clientX, clientY } = event
    const box = stage.current.getBoundingClientRect()
    return [(clientX - box.left - view.x) / view.k, (clientY - box.top - view.y) / view.k]
  }

  function edgeAt(point, candidate) {
    const withinReach = endpoint => endpoint.distance * view.k <= edgeHitRadius
    if (candidate) {
      const endpoint = boundaryPoint(candidate, point)
      return withinReach(endpoint) ? endpoint : null
    }
    // A group has no interactive body, and the pointer can be just outside a card.
    const [x, y] = point
    const reach = edgeHitRadius / view.k
    return doc.nodes.reduceRight((closest, node) => {
      if (x < node.x - reach || x > node.x + node.width + reach ||
        y < node.y - reach || y > node.y + node.height + reach) return closest
      const endpoint = boundaryPoint(node, point)
      if (!withinReach(endpoint)) return closest
      return !closest || endpoint.distance < closest.distance ? endpoint : closest
    }, null)
  }

  function connectionAt(event, sourceId) {
    const point = canvasPoint(event)
    const hit = document.elementFromPoint(event.clientX, event.clientY)
    if (!stage.current.contains(hit) || hit.closest('.controls')) return { point, target: null }
    const card = hit.closest('[data-node-id]')
    const candidate = card && doc.nodes.find(node => node.id === card.dataset.nodeId)
    const port=hit.closest('[data-port]')?.dataset.port
    let target
    if(candidate&&port)target={id:candidate.id,side:port}
    else if(candidate&&mode==='link')target={id:candidate.id}
    else{
      target=edgeAt(point,candidate)
      if(!target&&candidate)target={id:candidate.id}
    }
    if(!target||target.id===sourceId)return {point,target:null}
    return {point,target}
  }


  function writeInside(node, block, point) {
    const inset = (n, extent, room) => Math.max(10,Math.min(n,extent-room))
    const at = node.moyuNote ?? {
      x: inset((point?.[0] ?? node.x+14)-node.x-6,node.width,130),
      y: inset((point?.[1] ?? node.y+20)-node.y-8,node.height,64),
    }
    setContextMenu(null)
    setSelected(block ? {type:'block',id:node.id,blockId:block.id} : {type:'node',id:node.id})
    setWriting({id:node.id,blockId:block?.id,at,started:false})
  }

  function insideText(node,block) {
    const editingHere = writing?.id === node.id && writing.blockId === block?.id
    const value = block ? block.text : node.moyuNote?.text
    const text = typeof value === 'string' ? value : ''
    const at = node.moyuNote ?? writing?.at
    const style = block ? blockBounds(node,editingHere ? expanded(block) : block) : {
      left: Math.max(6,Math.min(at?.x ?? 12,node.width-100)),
      top: Math.max(6,Math.min(at?.y ?? 12,node.height-50)),
      right: 10, bottom: 8,
    }
    function expanded(item) {
      return {...item,width:Math.max(96,item.width || 0),height:Math.max(60,item.height || 0)}
    }
    if (block) {
      style.left = style.x
      style.top = style.y
      delete style.x
      delete style.y
    }
    if (!editingHere) {
      if (!text) return null
      if (block) return <BlockMarkdown text={text} />
      const formatted = text.split(/(?<!=)==([^=\n]+)==(?!=)/g).map((part,i)=>i%2 ? <mark key={i}>{part}</mark> : part)
      return <div className="frame-note" style={style}>{formatted}</div>
    }
    return <textarea key="inside" autoFocus className="frame-input" aria-label={block ? t("方块文字", "Box text") : t("分组框文字", "Group text")}
      style={style} placeholder={t("输入文字…", "Type here…")} value={text}
      onPointerDown={e=>e.stopPropagation()} onContextMenu={e=>e.stopPropagation()}
      onBlur={()=>setWriting(null)}
      onPaste={block&&prefs.autoFence?cardFenceInput:undefined}
      onKeyDown={e=>{
        if(block&&prefs.autoFence)cardFenceInput(e)
        if (!e.nativeEvent.isComposing && (e.key==='Escape' || (e.metaKey && e.key==='Enter'))) {
          e.preventDefault()
          e.currentTarget.blur()
        }
      }}
      onChange={e=>{
        const text = e.target.value
        const patch = block ? {moyuBlocks:cardBlocks(node).map(b=>b.id===block.id ? {...expanded(b),text} : b)}
          : {moyuNote:text ? {...writing.at,text} : undefined}
        const next = withNode(node.id,patch)
        if (!writing.started) {
          commit(next)
          setWriting({...writing,started:true})
        } else setBoard({...board,doc:next})
      }} />
  }

  function doubleClick(event) {
    if (precise || mode !== 'pointer' || event.target.closest('.controls, textarea, button')) return
    if (event.target.closest('.card-text-editor, .card-block')) return
    const wire=event.target.closest('.edges [data-edge-id]')
    if(wire){
      const edge=doc.edges.find(e=>String(e.id)===wire.dataset.edgeId)
      const box=stage.current.getBoundingClientRect()
      if(edge)editLabel(edge,event.clientX-box.left,event.clientY-box.top)
      return
    }
    const card = event.target.closest('[data-node-id]')
    const node = card && byId.get(card.dataset.nodeId)
    if(node&&card.dataset.compact==='true'){visitCard(node);return}
    const point = canvasPoint(event)
    const endpoint = node && event.target.closest('.resize') ? boundaryPoint(node, point) : edgeAt(point, node)
    if (endpoint) {
      setSelected({ type: 'node', id: endpoint.id })
      setOrigin(endpoint)
      setAim({ point, target: null })
    } else if (!node && !event.target.closest('.edge-hit, .edge-label')) {
      const frame = !event.shiftKey && doc.nodes.findLast(n=>n.type==='group' &&
        point[0]>n.x && point[0]<n.x+n.width && point[1]>n.y && point[1]<n.y+n.height)
      if (frame) writeInside(frame,null,point)
      else add('text', { x: point[0], y: point[1] })
    }
  }

  function moved(event, drag) {
    const dx = event.clientX - drag.startX
    const dy = event.clientY - drag.startY
    return align({ ...drag, dx, dy, x: Math.round(dx / drag.view.k), y: Math.round(dy / drag.view.k) }, doc.nodes,event.altKey||!prefs.snap)
  }

  function move(event) {
    const drag = pointer.current
    if((!drag&&origin&&!space)||(drag?.kind==='wire'&&drag.pointerId===event.pointerId)){
      if(drag){
        if(!drag.active&&Math.hypot(event.clientX-drag.startX,event.clientY-drag.startY)<4)return
        drag.active=true
      }
      const hit=connectionAt(event,drag?drag.from.id:origin.id)
      if(!hit.target||hit.target.id!==aim?.target?.id||hit.target.side!==aim?.target?.side||
        hit.target.offset!==aim?.target?.offset)setAim(hit)
      return
    }
    if (drag?.pointerId !== event.pointerId) return
    const next = moved(event, drag)
    if (!drag.active && Math.hypot(next.dx, next.dy) < 4) return
    if (!drag.active) {
      drag.active = true
      if (!stage.current.hasPointerCapture(event.pointerId)) stage.current.setPointerCapture(event.pointerId)
    }
    if (drag.kind === 'pan') setView({ ...drag.view, x: drag.view.x + next.dx, y: drag.view.y + next.dy })
    else setGesture(next)
  }

  function position(node, drag) {
    if (!drag) return node
    if (drag.kind === 'block' && node.id === drag.node.id) {
      const initial = blockBounds(node, drag.block)
      const bounds = drag.resize ? resizeBlockBounds(node, initial, drag.resize, drag.x, drag.y) :
        blockBounds(node, { ...initial, x: initial.x + drag.x, y: initial.y + drag.y })
      if (Object.keys(initial).every(key => initial[key] === bounds[key])) return node
      return { ...node, moyuBlocks: cardBlocks(node).map(block =>
        block.id === drag.block.id ? { ...block, ...bounds } : block) }
    }
    if (drag.kind === 'resize' && node.id === drag.node.id) {
      const [horizontal, vertical] = drag.resize
      const width = Math.max(Math.min(120, node.width), node.width + horizontal * drag.x)
      const height = Math.max(Math.min(80, node.height), node.height + vertical * drag.y)
      if (width === node.width && height === node.height) return node
      return {
        ...node,
        width,
        height,
        x: horizontal < 0 ? node.x + node.width - width : node.x,
        y: vertical < 0 ? node.y + node.height - height : node.y,
      }
    }
    if (drag.kind === 'move' && (node.id === drag.node.id || drag.groupChildren.some(child => child.id === node.id))) {
      return { ...node, x: node.x + drag.x, y: node.y + drag.y }
    }
    return node
  }

  function finish(event) {
    const drag = pointer.current
    if (drag?.pointerId !== event.pointerId) return
    pointer.current = null
    setGesture(null)
    if(drag.kind==='wire'){
      const {target}=event.type==='pointerup'?connectionAt(event,drag.from.id):{}
      if(target&&(drag.armed||drag.active))addConnection(drag.from,target)
      else if(drag.armed||drag.active||event.type!=='pointerup'){
        const hit=document.elementFromPoint(event.clientX,event.clientY)
        if(event.type==='pointerup'&&drag.active&&hit===stage.current){
          const box=hit.getBoundingClientRect()
          setContextMenu({type:'extend',from:drag.from,point:canvasPoint(event),
            x:event.clientX-box.left,y:event.clientY-box.top})
        }
        setOrigin(null);setAim(null)
      }
      return
    }
    if (event.type !== 'pointerup') return
    if(drag.kind==='marquee'){
      const matches=drag.active?intersecting(doc.nodes,marqueeBounds(moved(event,drag))):[]
      setSelected(selectionFor([...drag.include,...matches]))
      changeMode('pointer')
      return
    }
    if (drag.kind === 'frame') {
      add('group', drag.start, drag.active ? frameBounds(moved(event, drag)) : undefined)
      return
    }
    if (drag.kind === 'block' && drag.resize && !drag.active && event.target.closest('.block-resize')) {
      const { dx, dy } = moved(event, drag)
      if (Math.hypot(dx, dy) < 4) startBlockArrow(event, drag.node, drag.block, true)
      return
    }
    if (!drag.active || drag.kind === 'pan') return
    const next = moved(event, drag)
    if (!next.x && !next.y) return
    if (drag.kind === 'edge') {
      updateEdge(drag.edgeId, { moyuBend: { x: drag.bend.x + next.x, y: drag.bend.y + next.y } })
    } else {
      const updatedNodes = doc.nodes.map(node => position(node, next))
      if (updatedNodes.some((node, index) => node !== doc.nodes[index])) commit({ ...doc, nodes: updatedNodes })
    }
  }

  function edit(node) {
    if (mode !== 'pointer' || precise || editing === node.id) return
    setSelected({ type: 'node', id: node.id })
    if(overview && node.type!=='group')setView(openCardView(node))
    setEditing(node.id)
  }

  function finishEdit(node, value) {
    const field = node.type === 'group' ? 'label' : 'moyuTitle'
    const title = value.trim()
    if (title !== (node[field] || '')) updateNode(node.id, { [field]: title })
    setEditing(null)
  }

  const moving=gesture&&['move','resize','block'].includes(gesture.kind)?gesture:null
  const nodes=useMemo(()=>moving?doc.nodes.map(n=>position(n,moving)):doc.nodes,[doc.nodes,moving])
  const byId=useNodeIndex(nodes)
  const selectedNode = selected?.type === 'node' ? byId.get(selected.id) : null
  function visitCard(node) {
    setSelected({ type:'node', id:node.id })
    changeMode('pointer')
    setContextMenu(null)
    setView(openCardView(node))
  }
  const selectedEdge = selected?.type === 'edge' ? doc.edges.find(edge => edge.id === selected.id) : null
  const menuNode = contextMenu?.type === 'node' ? byId.get(contextMenu.id) : null
  const labelEdge = contextMenu?.type==='label'&&doc.edges.find(e=>e.id===contextMenu.id)
  const menuEdge = contextMenu?.type === 'edge' ? doc.edges.find(edge => edge.id === contextMenu.id) : null
  function boardAction(id){
    const {subject,at,point,x,y}=contextMenu
    const node=byId.get(subject.id)
    const block=subject.type==='block'&&node?cardBlocks(node).find(b=>b.id===subject.blockId):null
    const center={x:point[0],y:point[1]}
    switch(id){
      case 'create':return add('text',center)
      case 'frame':return add('group',center)
      case 'select':return selectBoard()
      case 'fit':return fit()
      case 'undo':case 'redo':return history(id==='undo')
      case 'duplicate':return duplicate()
      case 'focus':return focusPicked()
      case 'remove':return remove(subject)
      case 'group':return groupSelection()
      case 'flow':case 'grid':case 'left':case 'top':return organize(id)
      case 'settings':return showMenu({clientX:at.x,clientY:at.y},subject)
      case 'label':return editLabel(selectedEdge,x,y)
      case 'dash':return updateEdge(subject.id,{moyuDashed:selectedEdge.moyuDashed?undefined:true})
      case 'flip':return updateEdge(subject.id,{fromEnd:selectedEdge.toEnd??'arrow',toEnd:selectedEdge.fromEnd??'none'})
      case 'reset':return chooseRoute(selectedEdge,'auto')
      case 'extend':return extendCard(node)
      case 'rename':return edit(node)
      case 'block':return addBlock(node)
      case 'link':
        setOrigin({id:node.id,blockId:block?.id})
        setSelected(null)
        return
      case 'write':{
        if(block||node.type==='group')return writeInside(node,block,point)
        if(overview)visitCard(node)
        requestAnimationFrame(()=>{
          const el=stage.current?.querySelector('[data-node-id="'+CSS.escape(node.id)+'"] .card-text-editor [contenteditable=true]')
          el?.focus({preventScroll:true})
        })
        return
      }
    }
  }
  const menuTime = typeof menuNode?.moyuTask?.completedAt === 'string' ? menuNode.moyuTask.completedAt : ''
  const precise = !!origin
  const routeEdge = mode === 'pointer' && !precise ? selectedEdge : null
  const target=origin&&aim?.target
  const {arrowSize,wireWidth} = overviewWire(view.k)
  const marquee=gesture?.kind==='marquee'?marqueeBounds(gesture):null
  const marked=marquee?new Set([...gesture.include,...intersecting(nodes,marquee)]):picked
  const grid=gridStep(view.k)
  const overview=view.k<prefs.overview/100
  const drawnCards=useVisibleCards(nodes,stage,view,[focusedCard,newTextCard,editing,writing?.id,
    origin?.id,target?.id,selectedNode?.id,menuNode?.id,gesture?.node?.id])
  const emphasis=selectedNode&&!origin&&!gesture&&mode==='pointer'?selectedNode.id:null
  const related=useRelated(doc.edges,emphasis)
  const drawnFrame = gesture?.kind === 'frame' ? frameBounds(gesture) : null
  const edgeDrag = gesture?.kind === 'edge' ? gesture : null
  const pendingEdge=useMemo(()=>target?connectionSpec(origin,target,newEdgeRoute,Symbol('wire')):null,
    [origin,target,newEdgeRoute])
  const edgePaths=useMemo(()=>{
    if(logic)return new Map()
    let edges=doc.edges
    if(edgeDrag)edges=edges.map(e=>e.id===edgeDrag.edgeId?{
      ...e,moyuBend:{x:edgeDrag.bend.x+edgeDrag.x,y:edgeDrag.bend.y+edgeDrag.y}
    }:e)
    if(pendingEdge)edges=[...edges,pendingEdge]
    return layoutEdges(nodes,edges)
  },[nodes,doc.edges,edgeDrag,pendingEdge,logic])
  const preview=pendingEdge?edgePaths.get(pendingEdge.id):
    origin&&aim&&byId.has(origin.id)&&looseEnd(byId.get(origin.id),origin,aim.point,newEdgeRoute)
  const activeEdge=mode==='pointer'&&!origin?selectedEdge:null
  const drawEdges=activeEdge?[...doc.edges.filter(e=>e!==activeEdge),activeEdge]:doc.edges
  const resizeCursor = gesture?.resize?.[2]
  const moveKeys=['left','right','up','down'].map(hint).filter(Boolean).join(' ')
  const gripTitle=moveKeys?t("拖动移动卡片，或按 ", "Drag to move, or press ")+moveKeys+t(" 微调", " to nudge"):t("拖动移动卡片", "Drag to move the card")
  const status = precise?t("连接到卡片或拖至空白处 · Esc 取消", "Connect to a card or drag to empty space · Esc to cancel"):mode==='link'?t("拖动连线，或依次点两张卡片", "Drag to connect or click two cards in sequence"):
    mode==='marquee'?t("拖动框选 · Shift 加选", "Drag to select · Shift to add"):mode==='hand'||space?t("拖动画布平移", "Drag to pan"):
    mode==='frame'?t("拖动绘制分组框", "Drag to draw a group"):selected?.type==='many'?marked.size+t(" 项已选 · Esc 取消", " selected · Esc to clear"):
    activeEdge?t("双击编辑标签 · 右键设置连线", "Double-click to edit the label · Right-click for options"):
    overview?t("悬停预览 · 双击卡片放大查看", "Hover to preview · Double-click a card to zoom in"):selectedNode?t("拖动标题移动", "Drag the title to move")+(hint('focusCard')?' · '+hint('focusCard')+t(" 聚焦", " Focus"):''):
    t("双击新建卡片", "Double-click to create a card")+(hint('holdPan')?t(" · 按住", " · Hold ")+hint('holdPan')+t("平移", " to pan"):'')

  useEffect(() => {
    function keys(event) {
      if (event.isComposing) return
      const key = event.key.toLowerCase()
      if (desktop && (event.ctrlKey || event.metaKey) && event.shiftKey && key === 'n') {
        event.preventDefault()
        if (!event.repeat) desktop.postMessage(JSON.stringify({ action: 'newWindow' }))
        return
      }
      if (desktop&&workspaceVisible&&!switchTo&&!pendingFileAction.current&&!event.defaultPrevented&&
        (event.metaKey||event.ctrlKey)&&!event.altKey&&!event.shiftKey&&['n','o'].includes(key)&&!document.querySelector('dialog[open]')){
        event.preventDefault()
        if(!event.repeat)fileActions.current?.querySelector(key==='n'?'[data-action=new]':'[data-action=open]')?.click()
        return
      }
      if (workspaceVisible || switchTo || pendingFileAction.current || event.target.closest?.('.folder-workspace')) return
      if (contextMenu && key === 'escape') {
        event.preventDefault()
        contextMenuElement.current?.querySelector('input:focus')?.blur()
        setContextMenu(null)
        return
      }
      if (pointer.current && key !== 'escape') return
      const command = event.ctrlKey || event.metaKey
      if (command && ['n', 'o', 's'].includes(key)) {
        event.preventDefault()
        const action = key === 'n' ? 'new' : key === 'o' ? 'open' : event.shiftKey ? 'saveAs' : 'save'
        if (/INPUT|TEXTAREA/.test(event.target.tagName) || event.target.isContentEditable) event.target.blur()
        requestAnimationFrame(() => fileActions.current?.querySelector(`[data-action="${action}"]`)?.click())
        return
      }
      if(logic)return
      if (/INPUT|TEXTAREA|SELECT/.test(event.target.tagName) || event.target.isContentEditable ||
          event.target.closest?.('.navigator,.tree-popup,.project-bar,.project-history')) return
      if(event.target.closest?.('.folder-document,.ic-board,.ai-panel,.context-menu,dialog')||document.querySelector('dialog[open]'))return
      if(pointer.current&&key!=='escape')return
      if(command&&!event.altKey&&!event.shiftKey&&key==='g'&&picked.size>1){
        event.preventDefault()
        if(!event.repeat)groupSelection()
        return
      }
      if(command&&!event.altKey&&key==='enter'&&selectedNode?.type==='text'){
        event.preventDefault()
        if(!event.repeat)extendCard(selectedNode)
        return
      }
      if(command&&!event.altKey&&key==='d'&&picked.size){
        event.preventDefault()
        if(!event.repeat)duplicate()
        return
      }
      if(command&&!event.altKey&&['=','+','-','0'].includes(key)){
        event.preventDefault()
        zoom(key==='0'?1/view.k:key==='-'?.8:1.25)
        return
      }
      if (command && ['z', 'y'].includes(key)) {
        event.preventDefault()
        history(key === 'z' && !event.shiftKey)
        return
      }
      if (command || event.altKey) return
      if (key === 'escape') {
        if (pointer.current) cancelGesture()
        else {
          setSelected(null)
          changeMode('pointer')
        }
        return
      }
      const direction = directions[key]
      if(direction&&picked.size&&mode!=='link'){
        event.preventDefault()
        const step=event.shiftKey?10:1
        const ids=movingIds(doc.nodes,picked)
        const next={...doc,nodes:doc.nodes.map(n=>ids.has(n.id)?{...n,x:n.x+direction[0]*step,y:n.y+direction[1]*step}:n)}
        if(event.repeat)setBoard({doc:next,title})
        else commit(next)
        return
      }
      if(event.code==='Space'&&!event.target.closest?.('button:focus-visible')){
        event.preventDefault()
        setSpace(true)
        return
      }
      if(event.repeat)return
      if(key==='enter'&&selectedEdge&&mode==='pointer'&&!event.target.closest('button')){
        event.preventDefault()
        const path=edgePaths.get(selectedEdge.id)
        editLabel(selectedEdge,view.x+path.x*view.k,view.y+path.y*view.k)
        return
      }
      if(key==='n')add('text')
      if(key==='f')focusPicked()
      if(key==='m')stage.current.querySelector('[data-board-map]')?.click()
      if (key === 'delete' || key === 'backspace') { event.preventDefault(); remove() }
      if (key === 't' && !event.repeat) requestSwitch('blank')
      if (key === 'g') add('group')
      if (key === 'v') changeMode('pointer')
      if (key === 'h') changeMode('hand')
      if (key === 'c') changeMode('link')
      if (key === '0') fit()
    }
    function pasteVideo(event) {
      if (logic || event.defaultPrevented || workspaceVisible || switchTo || pendingFileAction.current ||
        pointer.current || mode !== 'pointer' || origin ||
        event.target.closest?.('input, textarea, select, [contenteditable], .context-menu, .folder-workspace')) return
      const text = event.clipboardData?.getData('text/plain').trim()
      if (!text || text.length > 4096) return
      const directUrl = webUrl(text)
      const links = directUrl ? [[directUrl]] : webContent(text).links
      const url = links.length === 1 ? links[0][0] : null
      if (!url || !isBilibiliVideo(url)) return
      event.preventDefault()
      const width = 320
      const height = 276
      const node = {
        id: id(), type: 'link', url, width, height,
        x: Math.round((stage.current.clientWidth / 2 - view.x) / view.k - width / 2),
        y: Math.round((stage.current.clientHeight / 2 - view.y) / view.k - height / 2),
      }
      commit({ ...doc, nodes: [...doc.nodes, node] })
      setSelected({ type: 'node', id: node.id })
      setContextMenu(null)
    }
    const surface=stage.current
    const boardCommand=({detail})=>{
      if(logic||workspaceVisible||switchTo||pointer.current||pendingFileAction.current)return
      if(detail==='marquee'||detail==='frame')changeMode(mode===detail?'pointer':detail)
      else if(picked.size>1&&!doc.nodes.some(n=>picked.has(n.id)&&n.type==='group'))organize(detail)
    }
    surface?.addEventListener('frock-board-command',boardCommand)
    window.addEventListener('keydown', keys)
    window.addEventListener('paste', pasteVideo)
    return () => {
      surface?.removeEventListener('frock-board-command',boardCommand)
      window.removeEventListener('keydown', keys)
      window.removeEventListener('paste', pasteVideo)
    }
  })

  function openWorkspaceCanvas(path,draw=false) {
    afterProjectWrites(()=>sendFileAction({ action: 'workspaceCanvas', draw:draw===true }, { path }))
  }

  function openCalendarTask({ path, absolute, nodeId }) {
    if (documentDirty || pendingFileAction.current) return
    if (absolute === (currentFile?.path ?? null)) focusCalendarTask(doc, nodeId)
    else if (path) afterProjectWrites(()=>sendFileAction({ action: 'workspaceCanvas', nodeId }, { path }))
  }

  function canOpenInPane(entry, otherPane) {
    if (entry.kind !== 'markdown' || !otherPane.current?.focusFile(entry.path)) return true
    setRightTarget(otherPane===rightDocument)
    return false
  }

  function closeSplit() {
    if (rightDocument.current?.dismiss()) setSplitVisible(false)
  }

  function toggleProjectBar() {
    setProjectMenu(null)
    remember('@ui',{topFolded:!topFolded})
    setTopFolded(!topFolded)
  }

  const projects = useMemo(() => [...parkedProjects, ...(projectFolder ? [{ ...projectFolder, dirty }] : [])]
    .sort((a, b) => a.name.localeCompare(b.name) || a.root.localeCompare(b.root)),
  [parkedProjects, projectFolder, dirty])
  const picker = { projects, recent: recentProjects, current: projectFolder?.root,
    locked: busy, onChoose: requestSwitch }

  const groupProjects = simpleTools && !!projectFolder
  const projectTools = <>
    <Tool icon="plus" data-action="new" label={titleWithKey(desktop?t("新建项目", "New project"):t("新建画布", "New canvas"),'newProject')}
      disabled={busy} onClick={() => requestSwitch('new')}>{desktop ? t("新建项目", "New project") : t("新建画布", "New canvas")}</Tool>
    <Tool icon="open" data-action="open" label={titleWithKey(desktop?t("打开项目", "Open project"):t("打开白板", "Open board"),'openProject')}
      disabled={busy} onClick={() => requestSwitch('open')}>{desktop ? t("打开项目", "Open project") : t("打开", "Open")}</Tool>
  </>
  const toolsLabel = simpleTools ? t("展开完整工具栏", "Show full toolbar") : t("精简工具栏", "Compact toolbar")
  const splitTool = desktop && projectFolder && <Tool icon="panel" className="window-action" label={splitVisible ? t("关闭分屏", "Close split view") : t("左右分屏", "Split side by side")} active={splitVisible}
    disabled={rightDocumentDirty} onClick={() => {
      if (splitVisible) closeSplit()
      else setSplitVisible(true)
    }}><span>{simpleTools ? splitVisible ? t("关闭分屏", "Close split view") : t("左右分屏", "Split side by side") : t("分屏", "Split")}</span></Tool>
  const saveAsTool = !onSnapshot && <Tool icon="save" data-action="saveAs" label={titleWithKey(logic?t("逻辑图另存为", "Save diagram as"):t("白板另存为", "Save board as"),'saveAs')} disabled={busy || workspaceVisible || projectSave.saving} onClick={() => save(true)}>{desktop ? logic?t("逻辑图另存为", "Save diagram as"):t("白板另存为", "Save board as") : t("另存为", "Save as")}</Tool>

  const projectStatus=projectSave.error?t("保存失败","Save failed"):
    saveError?t("草稿保存失败","Draft save failed"):projectSave.saving?t("保存中…","Saving…"):
    dirty?projectSave.recovered?t("已恢复草稿","Recovered draft"):t("待保存","Pending"):
    currentFile?t("已自动保存","Autosaved"):t("编辑后自动保存","Autosave on edit")
  const activeTool = space ? 'hand' : ({hand:'hand',marquee:'marquee',frame:'group'})[mode]
  const navigationTools = <>
    <Tool icon="hand" label={titleWithKey(t("平移", "Pan"),'pan')+(hint('holdPan')?t(" · 按住", " · Hold ")+hint('holdPan')+t("临时平移", " to pan"):'')} active={mode==='hand'||space} onClick={()=>changeMode('hand')}>{simpleTools && t("平移", "Pan")}</Tool>
    <Tool icon="marquee" label={titleWithKey(t("框选", "Select area"),'marquee')+t(" · Shift 拖动", " · Shift-drag")} active={mode==='marquee'} onClick={()=>changeMode(mode==='marquee'?'pointer':'marquee')}>{simpleTools && t("框选", "Select area")}</Tool>
  </>
  const frameTool = <Tool icon="group" label={titleWithKey(t("绘制分组框", "Draw group"),'frame')+t(" · 双击框内写字 · Shift 双击新建卡片", " · Double-click inside to type · Shift-double-click to add a card")} active={mode==='frame'}
    onClick={()=>changeMode(mode==='frame'?'pointer':'frame')}><span>{simpleTools ? t("绘制分组框", "Draw group") : t("分组", "Group")}</span></Tool>
  const historyTools = <>
    <Tool icon="undo" label={titleWithKey(t("撤销", "Undo"),'undo')} disabled={!past.length} onClick={() => history(true)}>{simpleTools && t("撤销", "Undo")}</Tool>
    <Tool icon="redo" label={titleWithKey(t("重做", "Redo"),'redo')} disabled={!future.length} onClick={() => history(false)}>{simpleTools && t("重做", "Redo")}</Tool>
  </>

  return <div className="app-shell" data-simple={simpleTools} data-reading={workspaceVisible} data-compact={compactHeader} data-top-folded={!!topFolded} onKeyDownCapture={event=>{
    if (desktop && event.metaKey && event.altKey && event.code==='KeyT' && !event.isComposing) {
      event.preventDefault()
      event.stopPropagation()
      if (!event.repeat) toggleProjectBar()
    }
  }} onPointerDownCapture={event => {
    if (projectMenu && !event.target.closest('.project-history,.project-switch,.project-link[aria-current]')) setProjectMenu(null)
    if (contextMenu && !event.target.closest('.context-menu,.frock-actions')) {
      contextMenuElement.current?.querySelector('input:focus')?.blur()
      setContextMenu(null)
    }
  }}>
    {desktop && <button type="button" className="project-fold" aria-expanded={!topFolded}
      title={titleWithKey(topFolded?t("展开项目栏", "Show projects"):t("收起项目栏", "Hide projects"),'projectBar')} aria-label={topFolded?t("展开项目栏", "Show projects"):t("收起项目栏", "Hide projects")}
      onMouseDown={e=>e.preventDefault()} onClick={toggleProjectBar}>
      <Icon name="chevronDown" size={16}/>
    </button>}
    <header className="topbar">
      <div className="brand"><img className="brand-mark" src={appIcon} alt="" /><span>frock</span></div>
      <span className="divider" />
      {desktop && projects.length > 0 && <ProjectBar {...picker} onClose={closeProject}
        expanded={projectMenu === 'folders'} setExpanded={open => setProjectMenu(open ? 'folders' : null)} />}
      {compactHeader&&!workspaceVisible&&<Icon name={logic?"routeAuto":"board"} size={16}/>}
      <input key={title} className="board-name" aria-label={t("白板名称", "Board name")} title={currentFile?.path} readOnly={Boolean(currentFile)} defaultValue={title} onChange={event => {
        persistBoard({ doc, title: event.target.value.trim() || title, file: currentFile, dirty: true, drafts: canvasDrafts })
      }} onBlur={event => {
        const value = event.target.value.trim()
        if (value && value !== title) commit(doc, value)
        else event.target.value = title
      }} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }} />
      <div className="header-actions" ref={fileActions}>
        {projectSave.enabled?<button type="button" className="project-save" data-action="save"
          data-state={projectSave.error||saveError?'error':dirty||projectSave.saving?'pending':'saved'}
          title={projectSave.recovered?t("这是旧版草稿。继续编辑或点击此处可存入项目。","Recovered draft. Edit or click to save it to the project."):
            titleWithKey(t("自动保存到项目，点击立即保存","Autosave to project. Click to save now"),'save')+' · '+(currentFile?.path||projectFolder.root)}
          disabled={busy||workspaceVisible||projectSave.saving} onClick={()=>save()}>
          <Icon name={dirty||projectSave.saving?'clock':'check'} size={14}/><span role="status">{projectStatus}</span>
        </button>:<span className={`saved ${saveError ? 'error' : ''}`} title={currentFile?.path}>
          {onSnapshot ? (cloudCurrent ? t("云端已保存", "Saved to cloud") : '') :
            saveError ? t("草稿保存失败", "Draft save failed") : dirty ? t("有未保存更改", "Unsaved changes") : currentFile ? t("文件已保存", "Saved") : t("本地草稿", "Local draft")}
        </span>}
        {!groupProjects && projectTools}
        {!projectSave.enabled&&<Tool icon="save" data-action="save" label={titleWithKey(logic?t("保存逻辑图", "Save diagram"):t("保存整张画布", "Save entire canvas"),'save')} disabled={busy || workspaceVisible} onClick={() => save()}>{onSnapshot ? t("导出白板", "Export board") : t("保存", "Save")}</Tool>}
        {!desktop && saveAsTool}
        {desktop && !groupProjects && <ProjectPicker {...picker} recentOnly expanded={projectMenu === 'recent'}
          setExpanded={open => setProjectMenu(open ? 'recent' : null)} />}
        {desktop && <FloatingTools label={t("更多工具", "More tools")} key={topFolded ? 'folded' : 'open'}>
          {groupProjects && projectTools}
          {!workspaceVisible&&<Tool icon="routeAuto" label={t("新建独立逻辑图", "New standalone diagram")} disabled={busy||documentDirty}
            onClick={()=>setChoosingLogic(true)}><span>{t("新建独立逻辑图", "New standalone diagram")}</span></Tool>}
          {!workspaceVisible && saveAsTool}
          {(groupProjects || !workspaceVisible) && <hr/>}
          <Tool icon="plus" className="window-action" label={titleWithKey(t("新窗口", "New window"),'newWindow')}
            onClick={() => desktop.postMessage(JSON.stringify({ action: 'newWindow' }))}><span>{t("新窗口", "New window")}</span></Tool>
          <Tool icon="open" className="window-action" label={t("选择多个项目，各自在窗口中打开", "Open multiple projects in separate windows")}
            onClick={() => desktop.postMessage(JSON.stringify({ action: 'openProjectWindows' }))}><span>{t("多窗口打开", "Open in windows")}</span></Tool>
          {simpleTools && splitTool}
          <hr/>
          <Tool icon="grid" label={toolsLabel} onClick={()=>configure({simpleTools:!simpleTools})}>{toolsLabel}</Tool>
        </FloatingTools>}
        {!simpleTools && splitTool}
        <StudioSettings canvasOnly={!desktop}/>
        {desktop && <div className="ai-trigger" ref={setAiTrigger}/>}
        <input ref={file} type="file" accept=".canvas,.json" hidden onChange={async event => {
          const chosen = event.target.files[0]
          event.target.value = ''
          if (!chosen) return
          try { openBoard(await chosen.text(), chosen.name) }
          catch { setNotice(t("读取文件失败", "Could not read the file")) }
        }} />
      </div>
    </header>
    <div className={`workspace${splitVisible ? ' workspace-split' : ''}`}>
      <aside className={desktop?'sidebar navigator':'sidebar'} aria-label={t("侧边栏", "Sidebar")}>
        {!desktop && <div className="sidebar-heading"><h2>{t("画布大纲", "Canvas outline")}</h2>
          <Tool icon="addNote" label={titleWithKey(t("新建空白白板", "New blank board"),'newBoard')} disabled={busy || workspaceVisible || documentDirty}
            onClick={() => requestSwitch('blank')} /></div>}
        {desktop ? <>
          <SidebarTabs root={projectFolder?.root} value={sidebarView} change={setSidebarView}/>
          <div role="tabpanel" aria-labelledby="tab-files" id="nav-files" className="project-tree" hidden={outlineVisible} ref={setFileTree}/>
          <div role="tabpanel" aria-labelledby="tab-outline" id="nav-outline" className="outline-host" hidden={!outlineVisible} ref={setOutlineHost}>
            {outlineVisible&&!workspaceVisible&&!targetingRight&&<BoardIndex key={currentFile?.path??'draft'} title={title} nodes={doc.nodes} edges={doc.edges} nameOf={nameOf}
              current={selectedNode?.id} visit={visitCard}/>}
          </div>
        </> : <div className="outline">
          {nodes.map(node => <button className={selectedNode?.id === node.id ? 'current' : ''} key={node.id} onClick={()=>visitCard(node)}><span style={{ color: colorOf(node.color) }}><Icon name={node.type === 'group' ? 'group' : 'note'} size={16} /></span><span>{nameOf(node)}</span></button>)}
          {!nodes.length && <p>{t("还没有卡片", "No cards yet")}</p>}
        </div>}
        {!desktop && <div className="sidebar-bottom"><span>{nodes.length} {t("张卡片 ·", nodes.length===1?"card ·":"cards ·")} {doc.edges.length} {t("条连线", doc.edges.length===1?"connection":"connections")}</span></div>}
      </aside>
      {desktop && <div role="separator" aria-label={t("调整文件栏宽度", "Resize file pane")} aria-orientation="vertical" className="sidebar-grip" title={t("向左拖到底收起，双击恢复默认宽度", "Drag all the way left to collapse. Double-click to reset the width.")}
        onPointerDown={e => {
          if (e.button) return
          const grip = e.currentTarget
          grip.setPointerCapture(e.pointerId)
          grip.dataset.previous = document.documentElement.style.getPropertyValue('--custom-sidebar')
        }}
        onPointerMove={e => {
          const grip = e.currentTarget
          if (!grip.hasPointerCapture(e.pointerId)) return
          const x = e.clientX - grip.parentElement.getBoundingClientRect().left
          const collapse = x < 90 && !!document.querySelector('.mac-sidebar')
          grip.parentElement.classList.toggle('preview-collapse',collapse)
          const width = Math.round(Math.max(160,Math.min(innerWidth*.45,x)))
          document.documentElement.style.setProperty('--custom-sidebar',width+'px')
        }}
        onPointerUp={e => {
          const grip = e.currentTarget
          if (!grip.hasPointerCapture(e.pointerId)) return
          const style = document.documentElement.style
          if (grip.parentElement.classList.contains('preview-collapse')) {
            style.setProperty('--custom-sidebar',grip.dataset.previous)
            document.querySelector('.mac-sidebar[aria-expanded="true"]')?.click()
          } else {
            remember('@ui',{width:parseInt(style.getPropertyValue('--custom-sidebar'),10) || null})
          }
          grip.parentElement.classList.remove('preview-collapse')
          delete grip.dataset.previous
        }}
        onLostPointerCapture={e => {
          const grip = e.currentTarget
          if (grip.dataset.previous === undefined) return
          grip.parentElement.classList.remove('preview-collapse')
          document.documentElement.style.setProperty('--custom-sidebar',grip.dataset.previous)
          delete grip.dataset.previous
        }}
        onDoubleClick={() => {
          document.documentElement.style.removeProperty('--custom-sidebar')
          remember('@ui',{width:null})
        }} />}
      <div className="workspace-files" style={{'--left-pane':ratio+'%'}} data-target={rightTarget?'right':'left'}
        onFocusCapture={e=>{if(splitVisible&&e.currentTarget.contains(e.target)&&e.target.closest('.folder-document'))setRightTarget(!!e.target.closest('.split-document'))}}
        onPointerDownCapture={e=>{if(splitVisible && e.currentTarget.contains(e.target)&&!e.target.closest('.split-grip')) setRightTarget(!!e.target.closest('.split-document'))}}>
      {splitVisible && <div className="split-grip" role="separator" aria-label={t("调整左右分栏", "Resize panes")} aria-orientation="vertical"
        title={t("拖动调整分栏 · 双击平分", "Drag to resize · Double-click for equal widths")} onPointerDown={e=>{e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId)}}
        onPointerMove={e=>{
          if(!e.currentTarget.hasPointerCapture(e.pointerId)) return
          const box=e.currentTarget.parentElement.getBoundingClientRect()
          const min=Math.min(50,Math.max(20,26000/box.width))
          const next=Math.max(min,Math.min(100-min,(e.clientX-box.left)*100/box.width))
          setRatio(next)
          remember('@ui',{splitRatio:next})
        }} onDoubleClick={()=>{setRatio(50);remember('@ui',{splitRatio:50})}}/>}
      <main className={`stage board-surface mode-${mode} ${space?'space-pan':''} ${precise ? 'is-connecting' : ''} ${edgeDrag ? 'is-dragging-edge' : ''} ${resizeCursor ? 'is-resizing' : ''} ${gesture?.kind === 'move' ? 'is-moving-card' : ''}`} ref={stage} inert={workspaceVisible||busy}
        tabIndex={0} aria-label={logic?t("逻辑图", "Diagram"):t("无限画布", "Canvas")} onBlur={e=>{if(e.target===stage.current)delete e.target.dataset.pointerFocus}} data-pattern={pattern} data-overview={overview}
        style={{'--wire-width':wireWidth+'px','--wire-hit':Math.max(6,Math.min(32,14/view.k))+'px',backgroundSize:grid+'px '+grid+'px',backgroundPosition:(view.x%grid)+'px '+(view.y%grid)+'px','--dot':'.96px','--resize-cursor':resizeCursor}}
        onPointerDownCapture={logic?undefined:startGesture} onPointerDown={logic?undefined:event => begin(event)} onPointerMove={move} onPointerUp={finish}
        onPointerCancel={finish} onLostPointerCapture={event => { if (!event.buttons) finish(event) }}
        onPointerLeave={event => {
          if (precise) setAim(null)
          if (pointer.current?.pointerId === event.pointerId && !pointer.current.active) cancelGesture()
        }}
        onContextMenuCapture={event => {
          if (!origin) return
          event.preventDefault()
          event.stopPropagation()
          changeMode('pointer')
        }}
        onContextMenu={e=>{if(e.target===stage.current)openContextMenu(e,{type:'blank'})}}
        onDoubleClick={doubleClick}>
        {logic?<LogicBoard key={currentFile?.path??draftSequence} doc={doc} view={view} setView={setView}
          change={commit} history={history} canUndo={!!past.length} canRedo={!!future.length}
          selection={selectedNode?{node:selectedNode.id}:selectedEdge?{edge:selectedEdge.id}:null}
          select={item=>setSelected(!item?null:item.node?{type:'node',id:item.node}:{type:'edge',id:item.edge})}
          versions={desktop&&projectFolder&&currentFile?.path?.startsWith(projectFolder.root+'/')?()=>showVersions(true):null}/>:<>
        {marquee&&<div className="board-marquee" style={{left:view.x+marquee.x*view.k,top:view.y+marquee.y*view.k,
          width:marquee.width*view.k,height:marquee.height*view.k}}/>}
        {gesture?.guides?.map(({axis,line}) => <i key={axis} className={'snap-guide '+axis} style={{[axis==='x'?'left':'top']: view[axis]+line*view.k}} />)}
        <div className="world" style={{
          '--pan-x': `${view.x}px`, '--pan-y': `${view.y}px`, '--zoom': view.k,
          '--world-left': `${view.x / view.k}px`, '--world-top': `${view.y / view.k}px`,
        }}>
          <svg className="edges" aria-label={t("卡片连线", "Card connections")} data-tracing={!!(origin||activeEdge)}>
            {drawEdges.map(edge=>{
              const path=edgePaths.get(edge.id)
              const selection={type:'edge',id:edge.id}
              return <g key={edge.id} data-edge-id={edge.id} className={activeEdge===edge?'edge-selected':''}
                data-relation={related.size?(edge.fromNode===emphasis||edge.toNode===emphasis?'direct':'other'):undefined}
                data-route={edgeRoute(edge)} style={{'--edge-color':colorOf(edge.color)}}
                onPointerDown={event=>beginEdgeDrag(event,edge)}
                onContextMenu={event=>openContextMenu(event,selection)}>
                <path className="edge-gap" d={path.d}/>
                <path className={`edge-line ${edge.moyuDashed===true?'edge-dashed':''}`} d={path.d}/>
                {edge.fromEnd==='arrow'&&<path className="edge-arrowhead" data-end="start" d={arrowHead(path.start,arrowSize)}/>}
                {edge.toEnd!=='none'&&<path className="edge-arrowhead" data-end="end" d={arrowHead(path.end,arrowSize)}/>}
                <path className="edge-hit" d={path.d}>{edge.label&&<title>{edge.label}</title>}</path>
              </g>
            })}
            {drawEdges.map(edge=>{
              const label=edgePaths.get(edge.id).label
              const direct=edge.fromNode===emphasis||edge.toNode===emphasis
              if(overview&&activeEdge!==edge&&!direct)return null
              return label&&<text key={edge.id} data-edge-id={edge.id} data-relation={related.size?(direct?'direct':'other'):undefined} className={'edge-label'+(activeEdge===edge?' edge-selected':'')}
                x={label.x} y={label.y} textAnchor="middle" dominantBaseline="central"
                onPointerDown={event=>beginEdgeDrag(event,edge)}
                onContextMenu={event=>openContextMenu(event,{type:'edge',id:edge.id})}>
                <title>{edge.label}</title>{label.text}
              </text>
            })}
            {preview&&<>
              <path className="edge-gap" d={preview.d}/>
              <path className="edge-preview" data-snapped={!!target} d={preview.d}/>
              <path className="edge-arrowhead edge-preview-head" d={arrowHead(preview.end,arrowSize)}/>
            </>}
          </svg>
          {drawnFrame && <div className="canvas-node group frame-preview" aria-hidden="true"
            style={{ left: drawnFrame.x, top: drawnFrame.y, width: drawnFrame.width, height: drawnFrame.height }} />}
          {drawnCards.map(node => {
            const group = node.type === 'group'
            const blocks = cardBlocks(node)
            const blockActive = blocks.length && (mode==='link' || precise ||
              (selected?.type==='block' && selected.id===node.id) ||
              (gesture?.kind==='block' && gesture.node.id===node.id))
            const compact=overview&&!group&&!blockActive&&focusedCard!==node.id&&newTextCard!==node.id&&
              writing?.id!==node.id&&editing!==node.id
            const referenceUrl = node.type === 'link' && webUrl(node.url)
            const task = node.type === 'text' && node.moyuTask
            const heading = group ? node.label : node.moyuTitle
            const showContent = !compact && node.type === 'text'
            const markdown = showContent ? markdownLinks(node) : []
            const pdfs = showContent ? pdfLinks(node) : []
            const linkCount = markdown.length + pdfs.length
            const bodyText = showContent ? cardText(node) : ''
            const primaryFocus = newTextCard === node.id
            const webLinks = showContent ? new Map(webContent(bodyText).links) : null
            const attachedUrl = showContent && webUrl(node.moyuWebUrl)
            if (attachedUrl && !webLinks.has(attachedUrl)) webLinks.set(attachedUrl, '')
            const completedAt = typeof task?.completedAt === 'string' ? task.completedAt : ''
            const timeCollapsed = task?.timeCollapsed === true
            const active = marked.has(node.id)
            const shortestSide = Math.min(node.width, node.height)
            return <article key={node.id} data-node-id={node.id}
              data-linked={activeEdge&&(activeEdge.fromNode===node.id||activeEdge.toNode===node.id)||undefined}
              data-compact={compact||undefined} data-related={related.has(node.id)||undefined}
              data-colored={!!node.color} data-writable={node.type === 'text' || undefined}
              className={`canvas-node ${group ? 'group' : 'card'} ${task ? 'task-card' : ''} ${!compact && completedAt && !timeCollapsed ? 'has-expanded-time' : ''} ${active ? 'selected' : ''} ${origin?.id === node.id ? 'origin' : ''} ${target?.id === node.id ? 'connection-target' : ''}`}
              style={{
                left: node.x, top: node.y, width: node.width, height: node.height, '--card-color': colorOf(node.color),
                '--card-font-size': cardFontSizes.includes(node.moyuFontSize) ? `${node.moyuFontSize}px` : undefined,
                '--resize-edge-size': `${Math.min(12 / view.k, shortestSide / 4)}px`,
                '--resize-corner-size': `${Math.min(18 / view.k, shortestSide / 3)}px`,
              }}
              onPointerDown={event => begin(event, node)}
              onContextMenu={event => openContextMenu(event, { type: 'node', id: node.id })}>
              {!compact && completedAt && <div className={`task-time-layer ${timeCollapsed ? 'collapsed' : ''}`}>
                {!timeCollapsed && <time className="task-completed" dateTime={completedAt}
                  title={completedAt.replace('T', ' ')}>{t("完成于", "Completed")} {completedAt.replace('T', ' ')}</time>}
                <button type="button" className="task-time-toggle" aria-expanded={!timeCollapsed}
                  title={timeCollapsed ? t("展开完成时间", "Show completion time") : t("收起完成时间", "Hide completion time")}
                  aria-label={timeCollapsed ? t("展开完成时间", "Show completion time") : t("收起完成时间", "Hide completion time")}
                  onPointerDown={event => event.stopPropagation()}
                  onClick={() => updateNode(node.id, { moyuTask: { ...task, timeCollapsed: !timeCollapsed } })}>
                  <Icon name={timeCollapsed ? 'clock' : 'collapse'} size={15} />
                </button>
              </div>}
              <div className={group ? 'group-label' : 'card-kind'}
                data-narrow={group && overview && node.width*view.k < 90 || undefined}
                title={editing === node.id ? undefined : t("双击标题框命名 · 拖动移动", "Double-click to name · Drag to move")}
                onDoubleClick={event => {
                  event.stopPropagation()
                  if (!event.target.closest('input, button')) edit(node)
                }}>
                <Icon name={group ? 'group' : 'note'} size={14} />
                {editing === node.id ? <input className="card-title-input" aria-label={t("卡片标题", "Card title")}
                  autoFocus defaultValue={heading || ''} onFocus={event => event.currentTarget.select()}
                  onPointerDown={event => event.stopPropagation()}
                  onBlur={event => finishEdit(node, event.target.value)}
                  onKeyDown={event => {
                    if (event.nativeEvent.isComposing) return
                    if (event.key === 'Escape') {
                      event.preventDefault()
                      setEditing(null)
                    } else if (event.key === 'Enter') {
                      event.preventDefault()
                      event.currentTarget.blur()
                    }
                  }} /> :
                  <span className="card-title">{heading?<FormulaText text={heading}/>:(group ? t("未命名分组", "Untitled group") : task ? t("任务卡片", "Task card") : {
                    text: t("文字卡片", "Text card"), file: node.file,
                    link: referenceUrl && isBilibiliVideo(referenceUrl) ? t("视频卡片", "Video card") : t("链接引用", "Link reference"),
                  }[node.type])}</span>}
                {node.type === 'text' && mode !== 'link' && editing !== node.id && <button type="button" className="card-grip"
                  title={gripTitle} aria-label={`${t("移动卡片 ", "Move card ")}${nameOf(node)}`}
                  onFocus={() => {if(!picked.has(node.id))setSelected({ type:'node',id:node.id })}}
                  onClick={e=>{if(!e.shiftKey&&selected?.type!=='many')setSelected({type:'node',id:node.id})}}><Icon name="grip" size={16} /></button>}
              </div>
              {group && insideText(node)}
              {compact && <CardOverview node={node} scale={view.k}/>}
              {!group && !compact && (node.type === 'text' ? <>
                  {linkCount > 0 && <MarkdownPreviewStack multiple={linkCount > 1}>
                    {markdown.map(link => <DocumentCardPreview key={`markdown:${projectFolder?.root ?? ''}:${link.path}`}
                      desktop={desktop} root={projectFolder?.root} path={link.path} size={link.size}
                      height={link.height} zoom={view.k}
                      onResize={height => updateMarkdownLinks(node.id, markdown.map(item => item === link ? { ...item, height } : item))}
                      onOpen={() => folderWorkspace.current?.openMarkdown(link.path)} />)}
                    {pdfs.map(link => <DocumentCardPreview kind="pdf" key={`pdf:${projectFolder?.root ?? ''}:${link.path}`}
                      desktop={desktop} root={projectFolder?.root} path={link.path} size={link.size}
                      height={link.height} zoom={view.k}
                      onResize={height => updateNode(node.id, { moyuPdfLinks: pdfs.map(item => item === link ? { ...item, height } : item) })}
                      onOpen={page => folderWorkspace.current?.openPdf(link.path, page)} />)}
                  </MarkdownPreviewStack>}
                  <div className={`card-content web-preview-content card-text-content${linkCount ? ' markdown-card-notes' : ''}`}>
                    <CardTextEditor text={bodyText} autoFocus={primaryFocus}
                      editable={mode === 'pointer' && !precise && !workspaceVisible}
                      onFocus={() => {setFocusedCard(node.id);setSelected({ type: 'node', id: node.id })}} openLink={openWebLink}
                      onDraft={text=>draftCard(node,text)}
                      onCommit={() => {
                        setFocusedCard(prev=>prev===node.id?null:prev)
                        typingCard.current=null
                        setNewTextCard(current => current === node.id ? null : current)
                      }} />
                    {Array.from(webLinks, ([url, caption]) => <WebPreview key={url} url={url} caption={caption}
                      display={node.moyuWebDisplay} desktop={desktop} openLink={openWebLink} />)}
                  </div>
                </> : <ReferenceCardContent node={node} />)}
              {!compact && blocks.length > 0 && <div className="card-block-layer">
                <svg aria-hidden="true" className="card-block-lines" viewBox={`${node.x} ${node.y} ${node.width} ${node.height}`}>
                  {doc.edges.filter(edge => edge.fromNode === node.id &&
                    blocks.some(block => block.id === edge.moyuFromBlock)).map(edge => {
                    const path = edgePaths.get(edge.id)
                    return <g key={edge.id} className={selectedEdge?.id === edge.id ? 'edge-selected' : ''}
                      style={{ '--edge-color': colorOf(edge.color) }}>
                      <path className={`edge-line ${edge.moyuDashed === true ? 'edge-dashed' : ''}`} d={path.d} />
                      {edge.fromEnd === 'arrow' && <path className="edge-arrowhead" d={arrowHead(path.start, arrowSize)} />}
                    </g>
                  })}
                  {preview && origin?.id === node.id && origin.blockId && <path className="edge-preview" data-snapped={!!target} d={preview.d} />}
                </svg>
                {blocks.map(block => {
                  const { x, y, width, height } = blockBounds(node, block)
                  const blockSelection = { type: 'block', id: node.id, blockId: block.id }
                  if (writing?.id === node.id && writing.blockId === block.id) return insideText(node,block)
                  return <div key={block.id} role="button" tabIndex={0} className="card-block"
                    onKeyDown={event => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault()
                        event.stopPropagation()
                        if (mode === 'pointer' && !precise) writeInside(node,block)
                        else if (mode === 'link') startBlockArrow(event,node,block)
                      }
                    }}
                    aria-label={t("卡片内方块", "Box in card")} data-wire-block={block.id} title={t("双击内部写字 · 单击边框连线 · 拖动边框缩放 · 拖动内部移动", "Double-click inside to type · Click edge to connect · Drag edge to resize · Drag inside to move")}
                    aria-pressed={(selected?.type === 'block' && selected.id === node.id && selected.blockId === block.id) ||
                      (origin?.id === node.id && origin.blockId === block.id)}
                    style={{ left: x, top: y, width, height,
                      '--block-handle': `${Math.min(6 / view.k, width / 4, height / 4)}px` }}
                    onPointerDown={event => beginBlock(event, node, block)}
                    onDoubleClick={event => {
                      if (mode === 'pointer' && !precise && !event.target.closest('.block-resize')) {
                        writeInside(node, block)
                      }
                    }}
                    onClick={event => {
                      if(event.detail===0&&mode==='link')startBlockArrow(event,node,block)
                    }}
                    onContextMenu={event => {
                      event.stopPropagation()
                      openContextMenu(event, blockSelection)
                    }}>
                    {insideText(node,block)}
                    {mode === 'pointer' && !precise && resizeHandles.map(([side, horizontal, vertical, cursor]) =>
                      <span key={side} className={`block-resize block-resize-${side}`} aria-hidden="true"
                        style={{ cursor }} onPointerDown={event => beginBlock(event, node, block, [horizontal, vertical, cursor])} />)}
                  </div>
                })}
              </div>}
              {mode === 'link' && sides.map(side => <button type="button" key={side}
                data-port={side} className={`port port-${side}`} title={t("单击或拖动连线", "Click or drag to connect")} aria-label={`${nameOf(node)} ${side}${t("连接点", " connector")}`}
                onClick={event=>{if(event.detail===0)connect(node.id,side)}} />)}
              {mode === 'pointer' && !precise && resizeHandles.map(([side, horizontal, vertical, cursor]) => (
                <span key={side} aria-hidden="true" className={`resize resize-${side}`} style={{ cursor }}
                  onPointerDown={event => begin(event, node, [horizontal, vertical, cursor])} />
              ))}

            </article>
          })}
          {preview&&!origin.blockId&&<span className="port-indicator" style={{left:preview.start[0],top:preview.start[1]}}/>}
          {target&&preview&&<span className="port-indicator" style={{left:preview.end[0],top:preview.end[1]}}/>}
        </div>
        {overview && mode==='pointer' && !space && !precise && !gesture && !contextMenu && !workspaceVisible &&
          <OverviewPeek stage={stage} byId={byId} view={view}/>}
        {!workspaceVisible&&<CanvasQuickMarks key={currentFile?.path??draftSequence} stage={stage}
          doc={doc} view={view} onChange={commit} passive={!!(space||mode!=='pointer'||writing||focusedCard)}
          blocked={!!(busy||switchTo||gesture||contextMenu||editing)}
          onActivate={()=>{setSelected(null);changeMode('pointer')}}/>}
        {!nodes.length&&!canvasMarks(doc).length&&mode==='pointer'&&<EmptyBoard create={()=>add('text')} frame={()=>changeMode('frame')}/>}
        <div className="toolbar controls" aria-label={t("画布工具", "Canvas tools")} role="toolbar" onPointerDown={event=>event.stopPropagation()}>
          <Tool icon="pointer" label={titleWithKey(t("选择", "Select"),'pointer')} active={mode==='pointer'&&!space} onClick={()=>changeMode('pointer')}/>
          {!simpleTools && navigationTools}
          {!simpleTools && <span className="divider"/>}
          <Tool icon="cardPlus" label={titleWithKey(t("新建文字卡片", "New text card"),'newCard')} onClick={()=>add('text')}><span>{t("卡片", "Card")}</span></Tool>
          {!simpleTools && frameTool}
          <Tool icon="link" label={titleWithKey(t("连线", "Connect"),'connect')} active={mode==='link'} onClick={()=>changeMode(mode==='link'?'pointer':'link')}><span>{t("连线", "Connect")}</span></Tool>
          <span className="divider" />
          {simpleTools ? <FloatingTools label={t("更多画布工具", "More canvas tools")} activeIcon={activeTool}>
            {navigationTools}
            {frameTool}
            <hr/>
            {historyTools}
          </FloatingTools> : historyTools}
        </div>
          {(mode==='link'||routeEdge)&&<EdgeChoices label={routeEdge ? t("所选连线形状", "Selected route") : t("新连线形状", "New route")} choices={edgeRoutes} inToolbar
            value={routeEdge ? edgeRoute(routeEdge) : newEdgeRoute}
            onChange={route => {
              setNewEdgeRoute(route)
              if(routeEdge)chooseRoute(routeEdge,route)
            }} />}
        {contextMenu?.type==='quick'&&<BoardQuickMenu point={contextMenu.at}
          type={contextMenu.subject.type} node={selectedNode} edge={selectedEdge}
          available={!!doc.nodes.length} canUndo={!!past.length} canRedo={!!future.length}
          canGroup={!nodes.some(n=>picked.has(n.id)&&n.type==='group')} act={boardAction}
          close={()=>setContextMenu(null)}/>}
        {contextMenu?.type==='extend'&&<BoardMenu
          anchor={contextMenuElement} cancel={()=>setContextMenu(null)}
          create={()=>add('text',{x:contextMenu.point[0],y:contextMenu.point[1]},null,contextMenu.from)}/>}
        {selectedNode?.type==='text'&&!gesture&&mode==='pointer'&&!origin&&!editing&&!writing&&!contextMenu&&
          focusedCard!==selectedNode.id&&<CardActions extend={()=>extendCard(selectedNode)} duplicate={duplicate} focus={focusPicked}
            menu={e=>{const b=e.currentTarget.getBoundingClientRect()
              showMenu({clientX:b.left,clientY:b.bottom+6},selected)}}/>}
        {selected?.type==='many'&&!gesture&&mode==='pointer'&&<SelectionBar simple={simpleTools} nodes={nodes.filter(n=>picked.has(n.id))}
          group={groupSelection} arrange={organize} duplicate={duplicate} focus={focusPicked} remove={()=>remove()} clear={()=>setSelected(null)}/>}
        {selectedNode && selectedNode.type !== 'text' && !editing && <div className="properties controls" onPointerDown={event => event.stopPropagation()}>
          {colors.map((color, index) => <button key={color} type="button" className="swatch" title={colorNames()[index]} aria-label={colorNames()[index]} aria-pressed={(selectedNode.color || '') === color} style={{ '--swatch': colorOf(color) }} onClick={() => updateNode(selectedNode.id, { color: color || undefined })} />)}
          <Tool icon="trash" label={titleWithKey(t("删除所选内容", "Delete selection"),hint('remove')?'remove':'removeAlt')} onClick={() => remove()} />
        </div>}
        {menuNode?.type === 'group' && <div ref={contextMenuElement} className="context-menu controls"
          role="dialog" aria-label={t("分组框设置", "Group settings")} onPointerDown={event => event.stopPropagation()}
          onContextMenu={event => event.preventDefault()}>
          <button type="button" onClick={()=>writeInside(menuNode)}>{menuNode.moyuNote ? t("编辑框内文字", "Edit group text") : t("添加框内文字", "Add group text")}</button>
          <button type="button" className="context-menu-delete" onClick={() => remove(contextMenu)}>
            <Icon name="trash" size={16} />{t("删除分组框", "Delete group")}
          </button>
        </div>}
        {menuNode?.type === 'link' && <div key={menuNode.id} ref={contextMenuElement} className="context-menu settings-menu controls"
          role="dialog" aria-label={t("链接卡片设置", "Link card settings")} onPointerDown={event => event.stopPropagation()}
          onContextMenu={event => event.preventDefault()}>
          <WebLinkSettings node={menuNode} onChange={values => updateNode(menuNode.id, values)} />
          <button type="button" onClick={() => addBlock(menuNode)}>{t("添加方块", "Add box")}</button>
          <hr className="menu-divider" />
          <button type="button" className="context-menu-delete" onClick={() => remove(contextMenu)}>
            <Icon name="trash" size={16} />{t("删除卡片", "Delete card")}
          </button>
        </div>}
        {menuNode?.type === 'text' && <div key={menuNode.id} ref={contextMenuElement} className="context-menu task-menu settings-menu controls"
          role="dialog" aria-label={t("卡片设置", "Card settings")}
          onPointerDown={event => event.stopPropagation()} onContextMenu={event => event.preventDefault()}>
          <button type="button" onClick={() => addBlock(menuNode)}>{t("添加方块", "Add box")}</button>
          <label>{t("字体大小", "Font size")}
            <select value={cardFontSizes.includes(menuNode.moyuFontSize) ? menuNode.moyuFontSize : defaultCardFontSize}
              onChange={event => {
                const size = Number(event.target.value)
                updateNode(menuNode.id, { moyuFontSize: size === defaultCardFontSize ? undefined : size })
              }}>
              {cardFontSizes.map(size => <option key={size} value={size}>
                {size} px{size === defaultCardFontSize ? t("（默认）", " (default)") : ''}
              </option>)}
            </select>
          </label>
          <hr className="menu-divider" />
          <ColorPicker value={menuNode.color} defaultColor={defaultCardTone} onChange={color => updateNode(menuNode.id, { color })} />
          <hr className="menu-divider" />
          <label>{t("完成时间", "Completion time")}
            <input type="datetime-local" value={menuTime} onChange={event => setCompletionTime(menuNode, event.target.value)} />
          </label>
          {menuTime && <button type="button" aria-label={t("清除完成时间", "Clear completion time")} onClick={() => setCompletionTime(menuNode, '')}>{t("清除时间", "Clear time")}</button>}
          {desktop && <>
            <hr className="menu-divider" />
            <DocumentLinkSettings desktop={desktop} folder={projectFolder} links={markdownLinks(menuNode)}
              onChange={links => updateMarkdownLinks(menuNode.id, links)} onClose={() => setContextMenu(null)} />
            <DocumentLinkSettings kind="pdf" desktop={desktop} folder={projectFolder} links={pdfLinks(menuNode)}
              onChange={links => updateNode(menuNode.id, { moyuPdfLinks: links.length ? links : undefined })}
              onClose={() => setContextMenu(null)} />
          </>}
          <hr className="menu-divider" />
          <WebLinkSettings node={menuNode} onChange={values => updateNode(menuNode.id, values)} />
          {!menuNode.moyuTask && <>
            <hr className="menu-divider" />
            <button type="button" onClick={() => updateNode(menuNode.id, { moyuTask: {} })}>{t("转为任务", "Convert to task")}</button>
          </>}
          <hr className="menu-divider" />
          <button type="button" className="context-menu-delete" onClick={() => remove(contextMenu)}>
            <Icon name="trash" size={16} />{t("删除卡片", "Delete card")}
          </button>
        </div>}
        {(menuNode?.type === 'file' || contextMenu?.type === 'block') && <div ref={contextMenuElement}
          className="context-menu controls" role="dialog" aria-label={t("方块设置", "Box settings")}
          onPointerDown={event => event.stopPropagation()} onContextMenu={event => event.preventDefault()}>
          {menuNode ? <button type="button" onClick={() => addBlock(menuNode)}>{t("添加方块", "Add box")}</button> :
            <button type="button" className="context-menu-delete" onClick={() => remove(contextMenu)}>
              <Icon name="trash" size={16} />{t("删除方块", "Delete box")}
            </button>}
        </div>}
        {labelEdge&&<div key={labelEdge.id} ref={contextMenuElement} className="context-menu controls board-edge-title"
          onPointerDown={e=>e.stopPropagation()} onContextMenu={e=>e.stopPropagation()}>
          <Icon name="link" size={16}/>
          <input aria-label={t("连线标签", "Connection label")} placeholder={t("输入连线标签", "Enter a label")} autoFocus defaultValue={labelEdge.label||''}
            onFocus={e=>e.currentTarget.select()}
            onKeyDown={e=>{
              if(e.nativeEvent.isComposing)return
              if(e.key==='Escape')e.currentTarget.value=labelEdge.label||''
              if(e.key==='Escape'||e.key==='Enter'){
                e.stopPropagation()
                e.preventDefault()
                e.currentTarget.blur()
                stage.current.focus({preventScroll:true})
              }
            }}
            onBlur={e=>{
              const label=e.target.value.trim()
              if(label!==(labelEdge.label||''))updateEdge(labelEdge.id,{label})
              setContextMenu(null)
            }}/>
          <button aria-label={t("完成标签编辑", "Finish editing label")} title={t("完成", "Done")} onClick={()=>contextMenuElement.current?.querySelector('input')?.blur()}>
            <Icon name="check" size={16}/>
          </button>
        </div>}
        {menuEdge && <div key={menuEdge.id} ref={contextMenuElement} className="context-menu edge-menu settings-menu controls" role="dialog" aria-label={t("连线设置", "Connection settings")}
          onPointerDown={event => event.stopPropagation()} onContextMenu={event => event.preventDefault()}>
          <label>{t("连线标签", "Connection label")}
            <input key={menuEdge.id} autoFocus defaultValue={menuEdge.label || ''} placeholder={t("输入标签", "Enter label")}
              onChange={event => persistBoard({ title, doc: withEdge(menuEdge.id, { label: event.target.value }), file: currentFile, dirty: true, drafts: canvasDrafts })}
              onBlur={event => {
                const label = event.target.value
                if (label !== (menuEdge.label || '')) updateEdge(menuEdge.id, { label })
              }} onKeyDown={event => {
                if (event.key === 'Enter' && !event.nativeEvent.isComposing) event.currentTarget.blur()
              }} />
          </label>
          <ColorPicker value={menuEdge.color} defaultColor={defaultEdgeTone} onChange={color => updateEdge(menuEdge.id, { color })} />
          <EdgeChoices label={t("箭头", "Arrows")} choices={arrowOptions} value={edgeArrowOption(menuEdge)} onChange={value => {
            const { fromEnd, toEnd } = arrowOptions.find(option => option.value === value)
            updateEdge(menuEdge.id, { fromEnd, toEnd })
          }} />
          <hr className="menu-divider" />
          <EdgeChoices label={t("走线形状", "Routing")} choices={edgeRoutes} value={edgeRoute(menuEdge)}
            onChange={route=>chooseRoute(menuEdge,route)} />
          {menuEdge.moyuBend&&<button type="button" onClick={()=>updateEdge(menuEdge.id,{moyuBend:undefined})}>
            <Icon name="routeAuto" size={16}/>{t("重置弯折", "Reset bends")}</button>}
          <EdgeChoices label={t("线型", "Line style")} choices={strokeChoices} value={menuEdge.moyuDashed === true ? 'dashed' : 'solid'}
            onChange={stroke => updateEdge(menuEdge.id, { moyuDashed: stroke === 'dashed' ? true : undefined })} />
          <button type="button" className="context-menu-delete" onClick={() => remove(contextMenu)}>
            <Icon name="trash" size={16} />{t("删除连线", "Delete connection")}
          </button>
        </div>}
        <BoardFooter edgePaths={edgePaths} stage={stage} view={view} setView={setView} nodes={nodes} edges={doc.edges} ids={marked}
          status={status} pattern={pattern} changePattern={next=>configure({boardPattern:next})}
          visit={visitCard} viewKey={currentFile?.path || '@draft'} versions={desktop&&projectFolder&&currentFile?.path?.startsWith(projectFolder.root+'/')?()=>showVersions(true):null}
          fit={fit} zoom={zoom}/>
        </>}
        {!workspaceVisible&&<DiagramAI key={JSON.stringify(['draw',projectFolder?.root,currentFile?.path??draftSequence])}
          ref={drawingDialog} title={title} doc={doc} disabled={busy||!!switchTo} onApply={addDrawing}/>}
        {notice && <div className="notice" role="status">{notice}</div>}
      </main>
      {versions&&currentFile&&projectFolder&&<Versions path={currentFile.path.slice(projectFolder.root.length+1)}
        draft={JSON.stringify(doc,null,2)} desktop={desktop} root={projectFolder.root} close={()=>showVersions(false)}/>}
      {desktop && <FolderWorkspace ref={folderWorkspace} key={projectFolder?.root} desktop={desktop} visible={workspaceVisible}
        folder={projectFolder} treeHost={fileTree} currentFile={currentFile} navigationBusy={busy} openLink={openWebLink}
        calendarBoard={doc} calendarDrafts={canvasDrafts}
        onOpenCalendarTask={openCalendarTask}
        onNewBoard={() => requestSwitch('elsewhere')} onOpenProject={() => requestSwitch('open')}
        canvasWriting={projectSave.enabled&&(projectSave.saving||dirty&&!projectSave.recovered)}
        onRestoreDraft={currentFile && canvasDrafts.some(draft => draft.file === null) ?
          () => switchWorkspaceBoard(null, null) : undefined}
        onPathRenamed={renameCurrentFile} onPathRemoved={() => { setProjectSession({detached:true}); setCurrentFile(null); setSavedBoard(null) }}
        routeRight={targetingRight} rightPath={rightPath} onActivePath={setLeftPath}
        outlineHost={outlineVisible&&!targetingRight&&workspaceVisible?outlineHost:null}
        toggleOutline={toggleOutline} showFiles={()=>setSidebarView('files')}
        siblingDirty={rightDocumentDirty} onSiblingPathChange={change => rightDocument.current?.updateEntryPath(change)}
        onSelectEntry={entry => canOpenInPane(entry, rightDocument)}
        onOpenBeside={entry => rightDocument.current?.openEntry(entry)}
        onDirtyChange={setLeftDocumentDirty} onClose={() => setWorkspaceVisible(false)}
        onShowDocument={() => {projectSave.flush();setWorkspaceVisible(true);setRightTarget(false)}} onOpenCanvas={openWorkspaceCanvas} />}
      {desktop && projectFolder && <FolderWorkspace ref={rightDocument} key={`right:${projectFolder.root}`}
        desktop={desktop} split visible={splitVisible} folder={projectFolder} currentFile={currentFile} siblingDirty={leftDocumentDirty}
        outlineHost={outlineVisible&&targetingRight?outlineHost:null} onActivePath={setRightPath}
        toggleOutline={toggleOutline} showFiles={()=>setSidebarView('files')}
        navigationBusy={busy} openLink={openWebLink} calendarBoard={doc} calendarDrafts={canvasDrafts}
        onOpenCalendarTask={openCalendarTask} onSelectEntry={entry => canOpenInPane(entry, folderWorkspace)}
        onOpenBeside={entry => folderWorkspace.current?.openEntry(entry)}
        onDirtyChange={setRightDocumentDirty} onClose={closeSplit}
        onShowDocument={() => setSplitVisible(true)} onOpenCanvas={openWorkspaceCanvas} />}
      </div>
      {projectSave.error&&<div className="project-save-error" role="alert">
        <span><strong>{t("自动保存失败","Autosave failed")} · {title}</strong>{projectSave.error}</span>
        <button disabled={busy||projectSave.saving} onClick={()=>save()}>{t("重试保存","Retry save")}</button>
        <button disabled={busy||projectSave.saving||documentDirty} onClick={()=>save(true)}>{t("另存为…","Save as…")}</button>
      </div>}
      <AiPanel trigger={desktop&&!topFolded?aiTrigger:null} openLink={openWebLink}
        scope={JSON.stringify([projectFolder?.root,onBoard?'board':'file',onBoard?currentFile?.path??draftSequence:targetPath])}
        title={onBoard?title:targetPath?.split('/').at(-1)} doc={onBoard?doc:null} picked={picked}
        noteRef={onBoard?null:targetingRight?rightDocument:folderWorkspace}
        openDrawing={text=>drawingDialog.current?.open(text)} onApply={applyAiPlan} onUndo={undoAiPlan} />
    </div>
    {choosingLogic&&<NewLogicDialog cancel={()=>setChoosingLogic(false)} create={choice=>{
      setChoosingLogic(false)
      requestSwitch(choice)
    }}/>}
    {switchTo && <div className="modal-cover"><section className="modal" role="alertdialog" aria-modal="true"
      aria-labelledby="switch-title" onKeyDown={event => {
        if (event.key === 'Escape') setSwitchTo(null)
        if (event.key === 'Tab') {
          const buttons = [...event.currentTarget.querySelectorAll('button')]
          const boundary = event.shiftKey ? buttons[0] : buttons.at(-1)
          if (document.activeElement === boundary) {
            event.preventDefault()
            const next = event.shiftKey ? buttons.at(-1) : buttons[0]
            next.focus()
          }
        }
      }}>
      <h2 id="switch-title">{t("保存当前画布的更改？", "Save changes to this canvas?")}</h2>
      <p>{t('「','“')}{title}{t("」有未保存的更改。", "” has unsaved changes. You can save before choosing “")}{switchTo?.closeRoot ? t("关闭项目", "Close project") : switchTo === 'new' && desktop ? t("新建项目", "New project") :
        switchTo?.logicMode ? (switchTo.logicMode==='board'?t("新建白板", "New board"):t("新建电路图", "New circuit")) : switchTo === 'blank' || switchTo === 'elsewhere' || switchTo === 'new' ? t("新建空白白板", "New blank board") : t("打开其他内容", "Open another item")}{t("前，可以先保存当前画布。", "”.")}</p>
      <div><button autoFocus onClick={() => setSwitchTo(null)}>{t("取消", "Cancel")}</button><button onClick={() => {
        setSwitchTo(null)
        afterProjectWrites(()=>performSwitch(switchTo))
      }}>{t("不保存", "Don’t save")}</button><button className="primary" onClick={() => {
        setSwitchTo(null)
        if(projectSave.enabled)save(false,switchTo)
        else afterProjectWrites(()=>save(false,switchTo))
      }}>{onSnapshot ? t("导出并继续", "Export and continue") : t("保存并继续", "Save and continue")}</button></div>
    </section></div>}
  </div>
}

export default App
