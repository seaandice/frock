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
      assert.equal(fromEvent(keyEventOptions(defaultKey)),defaultKey,id)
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
