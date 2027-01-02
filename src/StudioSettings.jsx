import {t,useLanguage} from './i18n.js'
import {chooseLanguage} from './languagePreference.js'
import {createPortal} from 'react-dom'
import {useLayoutEffect,useRef,useState} from 'react'
import Icon from './Icons'
import {useSettings,configure,defaults} from './studioPreferences'
import {useShortcuts,keyLabel} from './shortcuts'
import ShortcutSettings from './ShortcutSettings'
import './StudioSettings.css'
import ModelSettings from './ModelSettings'
import UsageGuide from './UsageGuide'
import DrawingStandards from './DrawingStandards'
import NoteFontPicker from './NoteFontPicker'
import {noteFontStack} from './noteFonts.js'

// Guide links use the original page keys, independent of the display language.
const englishPages={'写作外观':'Writing & Appearance','编辑与保存':'Editing & Saving','无限画布':'Canvas','快捷键':'Shortcuts','AI 模型':'AI Models','绘图标准':'Drawing Standards','使用指南':'Guide'}
const pageTitle=key=>t(key,englishPages[key])
const settingsPages=()=>[
  ['写作外观','pen',[
    ['face',t("笔记字体", "Note font")],
    ['size',t("正文字号", "Font size"),13,26,1,' px'],['line',t("行高", "Line height"),1.4,2.4,.05,t(" 倍", "×")],
    ['width',t("页面宽度", "Page width"),620,1280,20,' px'],['fontCode',t("代码字号", "Code font size"),11,22,1,' px'],
    ['paper',t("纸张", "Paper"),[['system',t("跟随系统", "System")],['ivory',t("米白", "Ivory")],['white',t("亮白", "White")],['ink',t("墨黑", "Ink")]]],
    ['simpleTools',t("精简工具栏", "Compact toolbar"),t("把次要操作收进「更多工具」和「插入」，关闭可展开完整工具栏。", "Group extra actions under More Tools and Insert. Turn this off for the full toolbar.")]
  ]],
  ['编辑与保存','code',[
    ['instant',t("连续编辑", "Continuous editing"),t("跨段选择、撤销、查找替换。关闭后使用经典分段编辑，切换前请先结束输入。", "Select, undo and find across paragraphs. Finish typing before switching to the classic block editor.")],
    ['indent',t("缩进宽度", "Indentation"),[[2,t("2 个空格", "2 spaces")],[4,t("4 个空格", "4 spaces")]]],
    ['autoList',t("自动续写列表和引用", "Continue lists and quotes"),t("在空项目上回车即可退出。", "Press Return on an empty item to exit.")],
    ['autoFence',t("自动补全代码围栏", "Close code fences"),t("输入三个反引号时自动补上结束行，再按回车进入代码区。", "Insert a closing line as you type three backticks. Press Return to enter the code block.")],
    ['pairs',t("自动配对括号", "Pair brackets and quotes"),t("在连续编辑器中补齐括号与引号。", "Insert closing characters in the continuous editor.")],
    ['saveDelay',t("项目自动保存间隔", "Project autosave delay"),[[250,t("0.25 秒", "0.25 s")],[450,t("0.45 秒", "0.45 s")],[1000,t("1 秒", "1 s")],[2000,t("2 秒", "2 s")]]]
  ]],
  ['无限画布','board',[
    ['boardPattern',t("画布背景", "Canvas background"),[['dots',t("点阵", "Dots")],['grid',t("方格", "Grid")],['plain',t("纯色", "Plain")]]],
    ['wheel',t("滚轮操作", "Mouse wheel"),[['pan',t("平移", "Pan")],['zoom',t("缩放", "Zoom")]]],
    ['speed',t("缩放灵敏度", "Zoom sensitivity"),.4,2,.1,t(" 倍", "×")],
    ['snap',t("智能对齐", "Snap to edges"),t("拖动卡片时对齐相邻边缘，按住 Option 临时跳过。", "Align cards with nearby edges. Hold Option to move freely.")],
    ['overview',t("画布概览阈值", "Overview threshold"),20,85,1,'%'],
    ['reduceMotion',t("减少界面动效", "Reduce motion"),t("缩短界面过渡，保留编辑光标。", "Shorten transitions while keeping the editing cursor.")]
  ]],
  ['快捷键','typewriter',[]],
  ['AI 模型','chat',[]],
  ['绘图标准','logicGate',[]],
  ['使用指南','help',[]]
]
function Control({spec:[key,title,type,max,step,unit],value}){
  const change=next=>configure({[key]:next})
  if(key==='face')return <NoteFontPicker value={value} title={title} change={change}/>
  return <label className="studio-row">
    <span>{title}{typeof type==='string'&&<small>{type}</small>}</span>
    {Array.isArray(type)?<select value={value} onChange={e=>change(type.find(([v])=>String(v)===e.target.value)[0])}>
      {type.map(([v,label])=><option key={v} value={v}>{label}</option>)}</select>:
    typeof type==='string'?<input type="checkbox" role="switch" checked={value} onChange={e=>change(e.target.checked)}/>:
    <><input type="range" min={type} max={max} step={step} value={value} onChange={e=>change(+e.target.value)}/><output>{value}{unit}</output></>}
  </label>
}
export default function StudioSettings({canvasOnly=false}){
  const locale=useLanguage()
  const panels=settingsPages().filter(([name])=>!canvasOnly||name==='无限画布'||name==='快捷键')
  const dialog=useRef(null)
  const [tab,setTab]=useState(0)
  const [shortcutQuery,setShortcutQuery]=useState('')
  const [page,,fields]=panels[tab]
  const jump=(panel,query='')=>{
    const index=panels.findIndex(([name])=>name===panel)
    if(index<0)return
    setShortcutQuery(query)
    setTab(index)
  }
  const prefs=useSettings()
  const {settings}=useShortcuts()
  const [session,newSession]=useState(0)
  useLayoutEffect(()=>{
    const root=document.documentElement
    root.dataset.paper=prefs.paper
    root.dataset.motion=prefs.reduceMotion?'off':'on'
    const font=noteFontStack(prefs.face)
    for(const [key,value] of Object.entries({font,size:prefs.size+'px',line:prefs.line,width:prefs.width+'px',code:prefs.fontCode+'px'}))
      root.style.setProperty('--studio-'+key,value)
  },[prefs])
  useLayoutEffect(()=>{
    const show=e=>{
      // Expanded canvases use a modal for clipping, but still own a workspace.
      // Leave confirmation dialogs and other forms in front until dismissed.
      if(document.querySelector('dialog[open]:not(.ic-window)'))return
      if(e.type==='frock-model-settings'&&!canvasOnly)setTab(settingsPages().findIndex(([name])=>name==='AI 模型'))
      newSession(v=>v+1)
      dialog.current.showModal()
    }
    window.addEventListener('frock-settings',show)
    window.addEventListener('frock-model-settings',show)
    return ()=>{window.removeEventListener('frock-settings',show);window.removeEventListener('frock-model-settings',show)}
  },[canvasOnly])
  return <>
    <button className="studio-open" aria-label={t("设置", "Settings")} title={settings?t("设置（", "Settings (")+keyLabel(settings)+t('）',')'):t("设置", "Settings")} onClick={()=>{newSession(v=>v+1);dialog.current.showModal()}}><Icon name="sliders" size={17}/></button>
    {createPortal(<dialog className="studio-settings" ref={dialog} aria-label={t("设置", "Settings")} onClose={()=>{setShortcutQuery('');newSession(v=>v+1)}} onKeyDown={e=>e.stopPropagation()}>
      <div className="studio-frame">
        <aside><strong>{t("设置", "Settings")}</strong>{panels.map(([label,icon],i)=>
          <button key={label} data-page={label} aria-pressed={tab===i} onClick={()=>jump(label)}><Icon name={icon} size={16}/>{pageTitle(label)}</button>)}
          <label className="studio-language">
            <span><Icon name="globe" size={15}/>{t('界面语言','Language')}</span>
            <select aria-label={t('界面语言','Language')} value={locale} onChange={e=>chooseLanguage(e.target.value)}>
              <option value="zh-CN" lang="zh-CN">简体中文</option>
              <option value="en" lang="en">English</option>
            </select>
          </label>
        </aside>
        <section>
          <header>
            <strong>{page==='快捷键'?t('自定义快捷键','Customize Shortcuts'):pageTitle(page)}</strong>
            {fields.length>0&&<button type="button" className="studio-shortcuts" onClick={()=>jump('快捷键')}>
              <Icon name="typewriter" size={16}/>{t('自定义快捷键','Customize Shortcuts')}
            </button>}
            <button onClick={()=>dialog.current.close()} aria-label={t("关闭设置", "Close settings")}><Icon name="close" size={16}/></button>
          </header>
          {page==='AI 模型'?<ModelSettings key={session} cancel={()=>dialog.current.close()}/>:
           page==='绘图标准'?<DrawingStandards key={session} done={()=>dialog.current.close()}/>:
           page==='使用指南'?<UsageGuide key={session} jump={jump} done={()=>dialog.current.close()}/>:
           page==='快捷键'?<ShortcutSettings key={session} initialQuery={shortcutQuery} canvasOnly={canvasOnly} done={()=>dialog.current.close()}/>:<>
          <div className="studio-fields" key={tab+'-'+session}>
            {page==='写作外观'&&<div className="studio-sample"><b>{t("我的阅读笔记", "Reading notes")}</b><br/>{t("第一章 · Chapter 01", "Chapter 01 · An introduction")} <code>print(42)</code></div>}
            {fields.map(row=><Control key={row[0]} spec={row} value={prefs[row[0]]}/>)}
            {page==='编辑与保存'&&<p>{t("连续编辑使用上方的输入辅助。每次覆盖 Markdown 前保留本机历史，可在文档的「更多」中查看。历史记录只保存在这台电脑上。", "The typing aids above apply to the continuous editor. Before overwriting a Markdown file, frock saves a local copy. Find version history under More in the document toolbar. History stays on this Mac.")}</p>}
          </div>
          <footer><button onClick={()=>configure(Object.fromEntries(fields.map(([key])=>[key,defaults[key]])))}>{t("还原本页默认值", "Restore page defaults")}</button><button className="studio-done" onClick={()=>dialog.current.close()}>{t("完成", "Done")}</button></footer>
          </>}
        </section>
      </div>
    </dialog>,document.body)}
  </>
}
