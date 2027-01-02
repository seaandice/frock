import {useCallback,useLayoutEffect,useRef,useState} from 'react'
import {t,useLanguage} from './i18n.js'
import {categoryName,settingsChord} from './shortcutKeys.js'
import Icon from './Icons'
import {commands,fromEvent,getConflicts,keyLabel,resetShortcuts,setRecording,setShortcut,useShortcuts,validateShortcut} from './shortcuts'
import './ShortcutSettings.css'

// The standalone web canvas has no Markdown workspace or native app menus.
const canvasCommands=commands.filter(c=>c.contexts.some(scope=>scope==='board'||scope==='card')||
  ['settings','newProject','openProject','save','saveAs','undo','redo'].includes(c.id))
const glyphs = {command:'⌘',cmd:'⌘',mod:'⌘',meta:'⌘',option:'⌥',alt:'⌥',shift:'⇧',ctrl:'⌃',control:'⌃'}

function searchableKey(value){
  // Match both pasted Mac symbols and familiar names, regardless of modifier order.
  const text=value.toLowerCase().replace(/(command|cmd|mod|meta|option|alt|shift|ctrl|control)\s*[+-]?\s*/g,
    (_,name)=>glyphs[name]).replace(/([⌘⌥⇧⌃])\s*\+?\s*/g,'$1')
  const mods=[...'⌃⌥⇧⌘'].filter(symbol=>text.includes(symbol))
  return mods.join('')+text.replace(/[⌘⌥⇧⌃\s]/g,'').replace(/^[-−]$/,'minus')
}

function matches(command,binding,query){
  if(!query)return true
  const words=[command.label,categoryName(command.group),categoryName(command.scope),command.description].join(' ').toLowerCase()
  if(words.includes(query))return true
  if(!binding)return t('未设置','unassigned').includes(query)
  const needle=searchableKey(query)
  const combo=searchableKey(binding)
  if(!needle)return false
  const shown=searchableKey(keyLabel(binding))
  if(/^[⌘⌥⇧⌃]+[^⌘⌥⇧⌃]/.test(needle))return needle===combo||needle===shown
  return combo.includes(needle)||shown.includes(needle)
}

export default function ShortcutSettings({done,initialQuery='',canvasOnly=false}){
  const english=useLanguage()==='en'
  const bindings=useShortcuts()
  const catalog=canvasOnly?canvasCommands:commands
  const groups=[...new Set(catalog.map(c=>c.group))]
  const [query,search]=useState(initialQuery)
  const [filter,choose]=useState('')
  const [view,setView]=useState('all')
  const [active,record]=useState(null)
  const [pending,showPending]=useState(null)
  const [notice,say]=useState('')
  const [error,warn]=useState('')
  const list=useRef(null)
  const cancelButton=useRef(null)
  const lastButton=useRef(null)
  const searchBox=useRef(null)
  const custom=commands.filter(c=>bindings[c.id]!==c.defaultKey)
  const needle=query.toLowerCase().trim()
  const results=catalog.filter(c=>(!filter||c.group===filter)&&matches(c,bindings[c.id],needle))
  const subsets={all:results,custom:results.filter(c=>bindings[c.id]!==c.defaultKey),empty:results.filter(c=>!bindings[c.id])}
  const visible=subsets[view]
  const sections=groups.map(group=>[group,visible.filter(c=>c.group===group)]).filter(([,rows])=>rows.length)

  const stop=useCallback(()=>{
    record(null)
    showPending(null)
    warn('')
    say('')
  },[record,showPending,warn,say])
  const focusPrevious=useCallback(()=>{
    requestAnimationFrame(()=>{
      const button=lastButton.current
      if(button?.isConnected&&!button.disabled)button.focus({preventScroll:true})
      else searchBox.current?.focus({preventScroll:true})
    })
  },[])
  const assign=useCallback((command,combo,approved=[])=>{
    const conflicts=combo?getConflicts(command.id,combo):[]
    stop()
    if(conflicts.some(c=>!approved.includes(c.id))){
      showPending({command,combo,conflicts})
      return
    }
    setShortcut(command.id,combo)
    say(combo?t('「'+command.label+'」已设为 '+keyLabel(combo),command.label+' is now '+keyLabel(combo)):
      t('已清除「'+command.label+'」的快捷键','Shortcut cleared for '+command.label))
    focusPrevious()
  },[focusPrevious,stop,showPending,say])

  useLayoutEffect(()=>{
    if(!active)return
    const capture=e=>{
      e.stopImmediatePropagation()
      if(e.isComposing||e.keyCode===229)return
      e.preventDefault()
      if(e.repeat)return
      if(e.key==='Escape'){stop();focusPrevious();return}
      if(['Shift','Control','Alt','Meta','CapsLock','Fn','AltGraph'].includes(e.key))return
      const combo=fromEvent(e)
      const problem=combo?validateShortcut(active.id,combo):t('无法识别这个按键，请换一个组合。','Key not recognized. Try another combination.')
      if(problem){warn(problem);return}
      assign(active,combo)
    }
    const captureChord=()=>{
      if(active.id==='settings'&&active.defaultKey===settingsChord)assign(active,settingsChord)
    }
    const outside=e=>{if(!lastButton.current?.contains(e.target))stop()}
    setRecording(true)
    window.addEventListener('frock-settings-chord',captureChord)
    window.addEventListener('keydown',capture,true)
    window.addEventListener('pointerdown',outside,true)
    window.addEventListener('blur',stop)
    return ()=>{
      window.removeEventListener('frock-settings-chord',captureChord)
      window.removeEventListener('keydown',capture,true)
      window.removeEventListener('pointerdown',outside,true)
      window.removeEventListener('blur',stop)
      setRecording(false)
    }
  },[active,assign,focusPrevious,stop])
  useLayoutEffect(()=>{
    if(!pending)return
    cancelButton.current?.focus({preventScroll:true})
    const escape=e=>{
      if(e.key==='Escape'&&!e.isComposing){
        e.stopImmediatePropagation()
        e.preventDefault()
        stop()
        focusPrevious()
      }
    }
    window.addEventListener('keydown',escape,true)
    return ()=>window.removeEventListener('keydown',escape,true)
  },[pending,stop,focusPrevious])
  useLayoutEffect(()=>{list.current.scrollTop=0},[query,filter,view])

  function start(event,command){
    stop()
    if(command===active)return
    lastButton.current=event.currentTarget
    event.currentTarget.focus({preventScroll:true})
    record(command)
  }
  function change(event,command,combo){
    lastButton.current=event.currentTarget.closest('.shortcut-row').querySelector('.shortcut-key')
    assign(command,combo)
  }
  function apply(){
    if(pending.reset){
      resetShortcuts()
      stop()
      choose('')
      setView('all')
      search('')
      say(t('已还原全部默认快捷键','All default shortcuts restored.'))
      searchBox.current.focus()
    }else assign(pending.command,pending.combo,pending.conflicts.map(c=>c.id))
  }
  function cancel(){
    stop()
    focusPrevious()
  }
  return <>
    <div className="shortcut-panel">
      <div className="shortcut-tools">
        <label className="shortcut-search">
          <Icon name="search" size={15}/>
          <input type="search" autoFocus value={query} ref={searchBox} aria-label={t('搜索命令或快捷键','Search commands or shortcuts')} placeholder={t('搜索命令或快捷键','Search commands or shortcuts')} spellCheck={false}
            onChange={e=>{stop();search(e.target.value)}}/>
        </label>
        <select className="shortcut-filter" value={filter} aria-label={t('按分类筛选快捷键','Filter shortcuts by category')} onChange={e=>{stop();choose(e.target.value)}}>
          <option value="">{t('全部分类','All categories')}</option>
          {groups.map(group=><option key={group} value={group}>{categoryName(group)}</option>)}
        </select>
      </div>
      <div className="shortcut-views" role="group" aria-label={t('按键位状态筛选','Filter by binding status')}>
        {[
          ['all',t('全部','All')],['custom',t('已自定义','Customized')],['empty',t('未设置','Unassigned')]
        ].map(([key,label])=><button type="button" key={key} data-shortcut-view={key}
          aria-pressed={view===key} onClick={()=>{stop();setView(key)}}>
          {label}<span>{subsets[key].length}</span>
        </button>)}
      </div>
      {pending?<div className="shortcut-confirm">
        <div role="alert">{pending.reset?
          t('还原全部默认快捷键？将清除 '+custom.length+' 项自定义设置。','Restore all defaults? This will clear '+custom.length+' custom shortcut'+(custom.length===1?'':'s')+'.'):
          english?<><b>{keyLabel(pending.combo)}</b> is assigned to {pending.conflicts.map(c=>c.label+' ('+categoryName(c.scope)+')').join(', ')}. Replace to move this shortcut to {pending.command.label}.</>:
          <><b>{keyLabel(pending.combo)}</b> 已用于{pending.conflicts.map(c=>'「'+c.label+'」（'+c.scope+'）').join('、')}。替换会解除原绑定，将快捷键分配给「{pending.command.label}」。</>}</div>
        <button type="button" ref={cancelButton} onClick={cancel}>{t('取消','Cancel')}</button>
        <button type="button" className={pending.reset?'shortcut-confirm-reset':'shortcut-replace'} onClick={apply}>{pending.reset?t('确认还原','Restore'):t('替换','Replace')}</button>
      </div>:<div className="shortcut-hint" aria-live="polite" aria-atomic="true" data-error={!!error} data-active={!!active}>
        {active?<><span>{error||t('正在录制「'+active.label+'」，请按下新组合键。','Press a new shortcut for '+active.label+'.')}</span><button type="button" onClick={cancel}>{t('取消','Cancel')} <kbd>Esc</kbd></button></>:
          <span>{notice||t('点按键位，再按下新的组合键。更改会自动保存。','Click a shortcut and press the new keys. Changes save automatically.')}</span>}
      </div>}
      <div className="shortcut-list" ref={list} aria-label={t('快捷键列表','Shortcut list')} role="region">
        {!visible.length&&<div className="shortcut-empty">
          <Icon name="typewriter" size={25}/>
          {view==='custom'&&!custom.length?t('还没有自定义快捷键','No custom shortcuts yet'):t('没有匹配的命令或快捷键','No matching commands or shortcuts')}
          <button type="button" onClick={()=>{stop();choose('');setView('all');search('');searchBox.current.focus()}}>{t('查看全部','Show all')}</button>
        </div>}
        {sections.map(([group,rows])=><div role="group" aria-label={categoryName(group)} key={group}>
          <h3>{categoryName(group)}</h3>
          {rows.map(c=>{
            const value=bindings[c.id]
            const display=value?keyLabel(value):t('未设置','Unassigned')
            const changed=value!==c.defaultKey
            const current=active===c
            const scope=c.scope===c.group?'':categoryName(c.scope)
            const actionName=t('「'+c.label+'」'+(scope?'（'+scope+'）':''),c.label+(scope?' ('+scope+')':''))
            const initial=c.defaultKey?keyLabel(c.defaultKey):t('未设置','Unassigned')
            return <div key={c.id} data-command={c.id} data-modified={changed} data-recording={current}
              className="shortcut-row">
              <div className="shortcut-label" title={[categoryName(c.scope),c.description].filter(Boolean).join(' · ')}>
                <span>{c.label}</span>
                {value===settingsChord?<small>{t('同时按下 Command 和 Shift，松开两键后打开','Press Command and Shift together, then release both')}</small>:
                  c.description&&<small>{c.description}</small>}
              </div>
              <span className="shortcut-scope">{scope}</span>
              <button type="button" className="shortcut-key" aria-pressed={current} data-empty={!value}
                aria-label={t('设置'+actionName+'快捷键，'+(current?'正在录制':'当前'+display),
                  'Set shortcut for '+actionName+', '+(current?'recording':'current shortcut '+display))}
                title={current?t('按 Esc 取消','Press Esc to cancel'):t('点按修改，默认 '+initial,'Click to edit · Default '+initial)} onClick={e=>start(e,c)}>
                {current?t('请按键…','Press keys…'):value?<kbd>{display}</kbd>:t('未设置','Unassigned')}
              </button>
              <button type="button" className="shortcut-clear" disabled={!value} title={t('清除快捷键','Clear shortcut')}
                aria-label={t('清除'+actionName+'快捷键','Clear shortcut for '+actionName)} onClick={e=>change(e,c,'')}><Icon name="close" size={15}/></button>
              <button type="button" className="shortcut-restore" disabled={!changed} title={t('还原默认值 · ','Restore default · ')+initial}
                aria-label={t('还原'+actionName+'的默认快捷键 '+initial,'Restore '+actionName+' to '+initial)} onClick={e=>change(e,c,c.defaultKey)}><Icon name="undo" size={15}/></button>
            </div>
          })}
        </div>)}
      </div>
    </div>
    <footer className="shortcut-footer">
      <button type="button" className="shortcut-reset" disabled={!custom.length} onClick={e=>{
        lastButton.current=e.currentTarget
        stop()
        showPending({reset:true})
      }}>{t('还原全部默认快捷键','Restore all shortcuts')}</button>
      <button type="button" className="studio-done" onClick={done}>{t('完成','Done')}</button>
    </footer>
  </>
}
