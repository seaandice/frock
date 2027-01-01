import {t} from './i18n.js'
import {hint,titleWithKey} from './shortcuts'
import {useRef,useState,useEffect} from 'react'
import Icon from './Icons'
import FloatingTools from './FloatingTools'
import BoardFinder from './BoardFinder'
import MiniMap from './BoardMinimap'
import {remember,recall} from './readingPosition'
import {MAX_SCALE,MIN_SCALE} from './boardGeometry'

function boardHelp(){
  return [
    [t("新建文字卡片", "New text card"),hint('newCard')],[t("全选画布", "Select all on canvas"),hint('selectAll')],[t("将所选放入分组", "Group selection"),hint('group')],
    [t("延伸卡片", "Extend card"),hint('extend')],[t("框选多张卡片", "Select multiple cards"),t("Shift 拖动", "Shift-drag")],[t("加选或取消", "Toggle selection"),t("Shift 单击", "Shift-click")],
    [t("临时平移", "Temporary pan"),hint('holdPan')&&hint('holdPan')+t(" 拖动", " Drag")],[t("缩放", "Zoom"),t("⌘ 滚轮 / 捏合", "⌘ + scroll / pinch")],[t("适应全部", "Fit all"),hint('fit')],
    [t("聚焦所选", "Focus selection"),hint('focusCard')],[t("复制所选", "Duplicate selection"),hint('duplicate')],[t("画布缩略图", "Canvas minimap"),hint('minimap')],[t("关闭工具", "Close tools"),'Esc']
  ]
}
function Action({icon,title,children,keyId,...props}){
  return <button type="button" aria-label={title} title={keyId?titleWithKey(title,keyId):title} {...props}>
    {icon&&<Icon name={icon} size={17}/>}{children}
  </button>
}

export function BoardFooter({stage,nodes,edges,edgePaths,ids,view,setView,fit,zoom,pattern,changePattern,status,visit,viewKey,versions}){
  const [panel,setPanel]=useState('')
  const [map,showMap]=useState(()=>!!recall('@ui').boardMap)
  const footer=useRef(null)
  function toggleMap(){
    setPanel('')
    showMap(!map)
    remember('@ui',{boardMap:!map})
  }
  useEffect(()=>{
    if(!panel)return
    const outside=e=>{if(!footer.current?.contains(e.target))setPanel('')}
    const escape=e=>{
      if(e.key==='Escape'){e.preventDefault();e.stopPropagation();setPanel('')}
    }
    document.addEventListener('pointerdown',outside,true)
    document.addEventListener('keydown',escape,true)
    return ()=>{
      document.removeEventListener('pointerdown',outside,true)
      document.removeEventListener('keydown',escape,true)
    }
  },[panel])
  const pop=name=>()=>setPanel(panel===name?'':name)
  return <div className="stage-footer controls" ref={footer} onPointerDown={event=>event.stopPropagation()}>
    <div className="board-hints">
      <Action icon="help" title={t("操作指南", "Quick guide")} aria-expanded={panel==='help'} onClick={pop('help')}/>
      <span>{status}</span>
    </div>
    {panel==='help'&&<div className="board-float board-help">
      <strong>{t("画布操作", "Canvas actions")}</strong>
      {boardHelp().map(([action,key])=><div key={action}>{action}<kbd>{key||t("未设置", "Not set")}</kbd></div>)}
    </div>}
    <div className="zoom">
      <BoardFinder key={viewKey} viewKey={viewKey} nodes={nodes} edges={edges} visit={visit} stage={stage} view={view} restore={setView} versions={versions}/>
      <Action icon={pattern} title={t("画布背景", "Canvas background")} aria-expanded={panel==='pattern'} onClick={pop('pattern')}/>
      <Action icon="minimap" data-board-map="" disabled={!nodes.length} title={t("导航图", "Minimap")} keyId="minimap" aria-pressed={map} onClick={toggleMap}/>
      <span className="divider"/>
      <Action icon="minus" title={t("缩小", "Zoom out")} keyId="zoomOut" disabled={view.k<=MIN_SCALE} onClick={()=>zoom(.8)}/>
      <Action className="zoom-value" title={t("缩放比例", "Zoom level")} aria-expanded={panel==='zoom'} onClick={pop('zoom')}>{Math.round(view.k*100)}%</Action>
      <Action icon="plus" title={t("放大", "Zoom in")} keyId="zoomIn" disabled={view.k>=MAX_SCALE} onClick={()=>zoom(1.25)}/>
      <span className="divider"/>
      <Action icon="fit" title={t("适应视图", "Fit view")} keyId="fit" onClick={()=>{fit();setPanel('')}}/>
    </div>
    {panel==='pattern'&&<div className="board-float board-pattern">
      {[['dots',t("点阵", "Dots")],['grid',t("方格", "Grid")],['plain',t("纯色", "Plain")]].map(([key,name])=>
        <Action key={key} title={name} icon={key} aria-pressed={pattern===key}
          onClick={()=>{changePattern(key);setPanel('')}}>{name}</Action>)}
    </div>}
    {panel==='zoom'&&<div className="board-float board-scale">
      <input type="range" min="-3.50656" max="1.60944" step=".01" aria-label={t("缩放比例", "Zoom level")}
        value={Math.log(view.k)} onChange={e=>zoom(Math.exp(Number(e.target.value))/view.k)}/>
      <div>{[.5,1,2].map(k=><button key={k} title={k===1?titleWithKey(t("恢复 100%", "Reset to 100%"),'zoomReset'):undefined} onClick={()=>{zoom(k/view.k);setPanel('')}}>{k*100}%</button>)}</div>
    </div>}
    {!panel&&map&&nodes.length>0&&<MiniMap edgePaths={edgePaths} stage={stage} nodes={nodes} edges={edges} view={view} setView={setView} ids={ids} close={toggleMap}/>}
  </div>
}

const layouts=()=>[
  ['alignLeft',t("左对齐", "Align left"),'left'], ['alignTop',t("顶部对齐", "Align top"),'top'],
  ['spaceX',t("水平等距", "Distribute horizontally"),'row'], ['spaceY',t("垂直等距", "Distribute vertically"),'column'],
  ['chapterTree',t("按连线分层排列", "Arrange by connections"),'flow','flow'], ['grid',t("按网格整理", "Arrange in grid"),'grid','grid']
]
export function SelectionBar({nodes,group,arrange,duplicate,focus,remove,clear,simple}){
  const arrangeTools=layouts().map(([icon,title,layout,keyId])=>
    <Action key={layout} icon={icon} title={title} keyId={keyId} onClick={()=>arrange(layout)}>{simple&&title}</Action>)
  return <div className="board-selection controls" onPointerDown={e=>e.stopPropagation()}>
    <span>{nodes.length} {t("项", nodes.length===1?"item":"items")}</span>
    {nodes.every(n=>n.type!=='group')&&<>
      <Action icon="group" title={t("将所选放入分组", "Group selection")} keyId="group" onClick={group}/>
      {simple?<FloatingTools icon="grid" label={t("排列卡片", "Arrange cards")}>{arrangeTools}</FloatingTools>:arrangeTools}
      <span className="divider"/>
    </>}
    <Action icon="fit" title={t("聚焦所选", "Focus selection")} keyId="focusCard" onClick={focus}/>
    <Action icon="copy" title={t("复制所选", "Duplicate selection")} keyId="duplicate" onClick={duplicate}/>
    <Action icon="trash" title={t("删除所选", "Delete selection")} keyId={hint('remove')?'remove':'removeAlt'} onClick={remove}/>
    <Action icon="close" title={t("取消选择", "Deselect")} onClick={clear}/>
  </div>
}

export function EmptyBoard({create,frame}){
  return <div className="board-empty controls">
    <svg viewBox="0 0 140 76" width="136" height="74" fill="none" aria-hidden="true">
      <path d="M35 39C77 39 65 25 106 30M35 39C77 39 65 59 106 56" stroke="#6aa8ea" strokeWidth="2"/>
      <g transform="rotate(-8 35 39)"><rect x="7" y="15" width="56" height="47" rx="9" fill="var(--surface)" stroke="#83b4f1" strokeWidth="1.5"/>
      <path d="M18 27h20m-20 9h34m-34 7h29" stroke="#73a6eb" strokeWidth="3" strokeLinecap="round"/></g>
      <rect x="92" y="13" width="37" height="22" rx="6" fill="#c6e4ff" stroke="#8ec4f4"/>
      <rect x="92" y="46" width="37" height="22" rx="6" fill="#b9ebd9" stroke="#87d6bc"/>
      <circle cx="62" cy="36" r="4" fill="#468dec" stroke="var(--surface)" strokeWidth="2"/>
    </svg>
    <strong>{t("从一张卡片开始", "Start with a card")}</strong>
    <p>{t("双击空白处写下想法，拖动卡片标题整理位置。", "Double-click empty space to capture an idea. Drag the card title to move it.")}</p>
    <div><Action title={t("新建卡片", "New card")} keyId="newCard" icon="plus" onClick={create}>{t("新建卡片", "New card")}</Action>
      <Action title={t("绘制分组", "Draw group")} keyId="frame" icon="group" onClick={frame}>{t("绘制分组", "Draw group")}</Action></div>
  </div>
}


export function CardActions({extend,focus,duplicate,menu}){
  return <div className="board-selection single-actions controls" onPointerDown={e=>e.stopPropagation()}>
    <Action icon="cardPlus" title={t("延伸卡片", "Extend card")} keyId="extend" onClick={extend}>{t("延伸卡片", "Extend card")}</Action>
    <span className="divider"/>
    <Action icon="fit" title={t("聚焦卡片", "Focus card")} keyId="focusCard" onClick={focus}/>
    <Action icon="copy" title={t("复制卡片", "Duplicate card")} keyId="duplicate" onClick={duplicate}/>
    <Action icon="more" title={t("卡片设置", "Card settings")} onClick={menu}/>
  </div>
}

export function BoardMenu({anchor,create,cancel}){
  return <div ref={anchor} className="context-menu controls board-create" role="dialog"
    aria-label={t("延伸连线", "Extend connection")} onPointerDown={e=>e.stopPropagation()} onContextMenu={e=>e.preventDefault()}>
    <Action icon="cardPlus" title={t("新建并连接卡片", "Create and connect a card")} onClick={create}>{t("新建并连接卡片", "Create and connect a card")}</Action>
    <Action icon="close" title={t("取消连线", "Cancel connection")} onClick={cancel}>{t("取消连线", "Cancel connection")}</Action>
  </div>
}
