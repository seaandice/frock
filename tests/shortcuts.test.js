import test from 'node:test'
import assert from 'node:assert/strict'
import {commands,defaults,menuIds,fromEvent,keyEventOptions,keyLabel,nativeKey,conflictsFor,restoreOverrides,validateShortcut,withShortcut} from '../src/shortcutKeys.js'

test('默认命令标识唯一；菜单、快捷键、按键名称一致且同一范围不冲突',()=>{
  assert.equal(commands.length,new Set(commands.map(c=>c.id)).size)
  assert.equal(menuIds.length,20)
  for(const {id,defaultKey,contexts} of commands){
    assert.ok(contexts.length)
    assert.equal(validateShortcut(id,defaultKey),'',id)
    assert.deepEqual(conflictsFor(defaults,id,defaultKey),[],id)
    if(defaultKey){
      if(defaultKey==='Mod-Shift')assert.equal(keyEventOptions(defaultKey),null)
      else assert.equal(fromEvent(keyEventOptions(defaultKey)),defaultKey,id)
      assert.ok(keyLabel(defaultKey).length)
    }
  }
})
test('每个命令都可独立改键、清空、重载和还原',()=>{
  for(const {id,defaultKey} of commands){
    const updated=withShortcut(defaults,id,'Mod-Ctrl-Shift-p')
    assert.equal(updated[id],'Mod-Ctrl-Shift-p',id)
    assert.deepEqual(restoreOverrides({[id]:updated[id]}),updated,id)
    const empty=withShortcut(updated,id,'')
    assert.equal(empty[id],'',id)
    assert.deepEqual(restoreOverrides({[id]:''}),empty,id)
    assert.deepEqual(withShortcut(empty,id,defaultKey),defaults,id)
  }
})
test('⌘⇧ 只用于 Mac 设置，保留带第三个按键的组合和自定义绑定',()=>{
  const settings=commands.find(c=>c.id==='settings')
  assert.ok(settings.contexts.includes('*')&&menuIds.includes(settings.id))
  assert.equal(defaults.toggleSidebar,'Mod-1')
  assert.equal(defaults.settings,'Mod-Shift')
  assert.equal(keyLabel(defaults.settings),'⌘⇧')
  assert.deepEqual(nativeKey(defaults.settings),{key:'',meta:true,ctrl:false,shift:true,alt:false})
  assert.equal(fromEvent({code:'ShiftLeft',key:'Shift',metaKey:true,shiftKey:true}),'')
  assert.equal(fromEvent({code:'KeyS',key:'S',metaKey:true,shiftKey:true}),defaults.saveAs)
  assert.equal(fromEvent({code:'KeyZ',key:'Z',metaKey:true,shiftKey:true}),defaults.redo)
  assert.equal(restoreOverrides({settings:'Mod-2'}).settings,'Mod-2')
  const changed=withShortcut(defaults,'settings','Mod-,')
  assert.equal(changed.settings,fromEvent({code:'Comma',key:'，',metaKey:true}))
  assert.deepEqual(restoreOverrides({settings:'Mod-,'}),changed)
  const saved=restoreOverrides({bold:'Mod-2'})
  assert.equal(saved.bold,'Mod-2')
  assert.equal(saved.settings,defaults.settings)
})
test('网页版保留原组合键，只有 Mac 客户端支持单独按下 ⌘⇧',async ctx=>{
  globalThis.window={}
  ctx.after(()=>{delete globalThis.window})
  const browser=await import('../src/shortcutKeys.js?browser')
  assert.equal(browser.defaults.settings,'Mod-,')
  assert.ok(browser.validateShortcut('settings','Mod-Shift'))
  window.webkit={messageHandlers:{canvas:{}}}
  const mac=await import('../src/shortcutKeys.js?mac')
  assert.equal(mac.defaults.settings,'Mod-Shift')
})
test('按物理按键识别中文标点、Option 特殊字符和组合键',()=>{
  assert.equal(fromEvent({code:'KeyB',key:'∫',altKey:true,metaKey:true}),'Mod-Alt-b')
  assert.equal(fromEvent({code:'Comma',key:'，',metaKey:true}),'Mod-,')
  assert.equal(fromEvent({key:'!',code:'Digit1',metaKey:true,shiftKey:true}),'Mod-Shift-1')
  assert.equal(fromEvent({key:'z',code:'KeyZ',ctrlKey:true}),'Ctrl-z')
  assert.equal(fromEvent({key:'z',code:'KeyZ',ctrlKey:true,metaKey:true}),'Mod-Ctrl-z')
  assert.equal(keyLabel('Mod-Ctrl-Alt-Shift-enter'),'⌃⌥⇧⌘↵')
  assert.equal(nativeKey('Mod-minus').key,'-')
  assert.equal(nativeKey('Mod-backslash').key,'\\')
  assert.equal(nativeKey(''),null)
})
test('输入法组合中和仅按修饰键不会录制',()=>{
  for(const key of ['Control','Meta','Alt','Shift','CapsLock','Dead','Unidentified','Escape'])
    assert.equal(fromEvent({key}),'')
  assert.equal(fromEvent({code:'KeyQ',metaKey:true,isComposing:true}),'')
  assert.equal(fromEvent({code:'KeyW',keyCode:229}),'')
})
test('问题连线与下划线独立于退出和整行选择，保留用户已有的自定义绑定',()=>{
  assert.equal(defaults.question,fromEvent({code:'KeyQ',metaKey:true}))
  assert.equal(defaults.underline,fromEvent({code:'KeyL',metaKey:true}))
  assert.equal(defaults.quit,fromEvent({code:'KeyQ',metaKey:true,altKey:true}))
  assert.equal(defaults.selectLine,fromEvent({code:'KeyL',ctrlKey:true}))
  assert.deepEqual(menuIds.filter(id=>['question','underline','quit'].includes(id)),['quit'])
  const restored=restoreOverrides({quit:'Mod-q',bold:'Mod-l'})
  assert.equal(restored.quit,'Mod-q')
  assert.equal(restored.question,'')
  assert.equal(restored.bold,'Mod-l')
  assert.equal(restored.underline,'')
  const remapped=withShortcut(defaults,'question','Mod-Shift-7')
  assert.equal(remapped.question,'Mod-Shift-7')
  assert.equal(remapped.quit,defaults.quit)
})
test('批注工具覆盖正文、主画布、内嵌画布和卡片，链接、查找与移动卡片独立生效',()=>{
  for(const id of ['question','underline']){
    assert.deepEqual(commands.find(c=>c.id===id).contexts,['live','classic','rich','source','board','inline','card','inlineText'])
    for(const other of ['link','find','findBoard','cardQuote','extend','editLabel','finishCard']){
      assert.ok(conflictsFor(defaults,id,defaults[other]).some(c=>c.id===other),other)
    }
    assert.ok(validateShortcut(id,'l'))
    assert.equal(restoreOverrides({link:defaults[id]})[id],'')
  }
  assert.equal(defaults.link,'Mod-k')
})
test('文字框限于 Markdown 正文，和画布命令可使用相同按键',()=>{
  const frame=commands.find(c=>c.id==='textFrame')
  assert.equal(frame.defaultKey,fromEvent({code:'KeyT',metaKey:true}))
  assert.deepEqual(frame.contexts,['live','classic','rich','source'])
  assert.equal(frame.group,commands.find(c=>c.id==='question').group)
  assert.equal(defaults.newBoard,'t')
  assert.equal(defaults.projectBar,'Mod-Alt-t')
  assert.ok(validateShortcut('textFrame','t'))
  assert.ok(conflictsFor(defaults,'textFrame',defaults.question).some(c=>c.id==='question'))
  assert.equal(restoreOverrides({bold:'Mod-t'}).textFrame,'')
  const shared=restoreOverrides({newCard:'Mod-t'})
  assert.equal(shared.newCard,'Mod-t')
  assert.equal(shared.textFrame,'Mod-t')
})
test('修改批注组合键后立即持久化，其他窗口可以同步或恢复默认值',async ctx=>{
  const win=new EventTarget(),messages=[]
  win.canvasInitial={readingPositions:{'@shortcuts':{overrides:{textFrame:'Mod-Shift-6'}}}}
  win.webkit={messageHandlers:{canvas:{postMessage:value=>messages.push(JSON.parse(value))}}}
  globalThis.window=win
  ctx.after(()=>{delete globalThis.window})
  const {bindings,setShortcut,resetShortcuts,setRecording}=await import('../src/shortcuts.js')
  assert.equal(bindings().textFrame,'Mod-Shift-6')
  setRecording(true)
  setShortcut('textFrame',defaults.underline)
  setRecording(false)
  const saved=messages.find(m=>m.action==='readingPositions').entries['@shortcuts'].overrides
  assert.deepEqual(saved,{textFrame:'Mod-l',underline:''})
  assert.deepEqual(restoreOverrides(saved),bindings())
  assert.deepEqual(messages.filter(m=>m.action==='shortcutMenu').at(-1).overrides,saved)
  assert.deepEqual(messages.filter(m=>m.action==='shortcutRecording').map(m=>m.active),[true,false])
  const count=messages.length
  win.dispatchEvent(new CustomEvent('frock-shortcuts-changed',{detail:{textFrame:'Mod-Ctrl-u'}}))
  assert.equal(bindings().textFrame,'Mod-Ctrl-u')
  assert.equal(messages.length,count)
  resetShortcuts()
  assert.deepEqual(bindings(),defaults)
  assert.deepEqual(messages.at(-1).overrides,{})
  let opens=0
  win.addEventListener('frock-settings',()=>opens++)
  const chord=()=>win.dispatchEvent(new Event('frock-settings-chord'))
  chord()
  assert.equal(opens,1)
  setRecording(true)
  chord()
  setRecording(false)
  setShortcut('settings','Mod-2')
  chord()
  setShortcut('settings','')
  chord()
  assert.equal(opens,1)
  resetShortcuts()
  chord()
  assert.equal(opens,2)
})
test('相同快捷键可用于独立场景，但应用菜单会与两个场景都冲突',()=>{
  let map=withShortcut(defaults,'bold','Mod-p')
  map=withShortcut(map,'newCard','Mod-p')
  assert.equal(map.bold,'Mod-p')
  assert.equal(map.newCard,'Mod-p')
  assert.deepEqual(conflictsFor(map,'save','Mod-p').map(c=>c.id),['bold','newCard'])
  const next=withShortcut(map,'save','Mod-p')
  assert.equal(next.bold,'')
  assert.equal(next.newCard,'')
  assert.equal(map.bold,'Mod-p')
  const swaps=restoreOverrides({bold:'Mod-i',italic:'Mod-b',selectNext:'Mod-d'})
  assert.equal(swaps.italic,'Mod-b')
  assert.equal(swaps.bold,'Mod-i')
  assert.equal(swaps.duplicate,'Mod-d')
})
test('保护普通文本输入，允许画布单键和功能键，忽略损坏的配置',()=>{
  for(const binding of ['a','Shift-b','enter','Mod-Shift','ctrl+A','Mod-nonsense','Mod-Mod-b','Mod-tab'])
    assert.ok(validateShortcut('bold',binding))
  assert.equal(validateShortcut('newCard','a'),'')
  assert.equal(validateShortcut('settings','f12'),'')
  assert.deepEqual(restoreOverrides({bogus:9,save:null,bold:[],settings:'x'}),defaults)
  assert.equal(restoreOverrides({focus:'Mod-b'}).bold,'')
})
