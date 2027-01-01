import test from 'node:test'
import assert from 'node:assert/strict'
import {language,setLanguage,subscribeLanguage,t} from '../src/i18n.js'
import {cardOverview} from '../src/boardOverview.js'
import {formatRange} from '../src/writing.js'
import {commands,defaults} from '../src/shortcutKeys.js'
import {findTopics,guideTopics} from '../src/guideTopics.js'
import {diagramTemplates} from '../src/ai/diagramTemplates.js'
import {standardFor} from '../src/ai/drawingStandards.js'

test('language defaults to Chinese and only valid changes notify subscribers',()=>{
  assert.equal(language(),'zh-CN')
  const seen=[]
  const off=subscribeLanguage(()=>seen.push(t('设置','Settings')))
  try{
    for(const code of ['zh-CN',undefined,'en-US','en','en',null,'zh-CN'])setLanguage(code)
    assert.deepEqual(seen,['Settings','设置'])
  }finally{off();setLanguage('zh-CN')}
})

test('switching language refreshes cached card labels without editing content or command IDs',()=>{
  const card=Object.freeze({type:'text',id:'c',text:'# 原始笔记'})
  const original=cardOverview(card)
  const bindings=commands.map(c=>[c.id,c.defaultKey])
  const template=diagramTemplates.circuit[0]
  try{
    setLanguage('en')
    const english=cardOverview(card)
    assert.equal(english.kind,'Note')
    assert.equal(english.title,original.title)
    assert.equal(formatRange('',0,0,'bold').insert,'**Bold text**')
    assert.equal(formatRange('原文',0,2,'bold').insert,'**原文**')
    assert.deepEqual(commands.map(c=>[c.id,c.defaultKey]),bindings)
    for(const cmd of commands)assert.doesNotMatch(cmd.label,/\p{Script=Han}/u,cmd.id)
    assert.deepEqual(findTopics('','全部',defaults).map(x=>x.id),guideTopics.map(x=>x.id))
    assert.ok(findTopics('language','全部',defaults).some(x=>x.id==='tools'))
    assert.equal(diagramTemplates.circuit[0].id,template.id)
    assert.equal(diagramTemplates.circuit[0].label,'Half adder')
    assert.equal(standardFor('circuit',{circuit:{rules:'保留我的规则'}}).rules,'保留我的规则')
  }finally{setLanguage('zh-CN')}
  assert.equal(cardOverview(card),original)
  assert.equal(template.label,'半加器')
  assert.equal(formatRange('',0,0,'bold').insert,'**加粗文字**')
})

test('Mac loads its own preference, updates other windows without posting back, and ignores invalid values',async ctx=>{
  const sent=[]
  const win=new EventTarget()
  win.canvasInitial={interfaceLanguage:'en'}
  win.webkit={messageHandlers:{canvas:{postMessage:value=>sent.push(JSON.parse(value))}}}
  ctx.after(()=>{setLanguage('zh-CN');delete globalThis.window;delete globalThis.document})
  globalThis.window=win
  globalThis.document={documentElement:{}}
  const {chooseLanguage}=await import('../src/languagePreference.js')
  assert.equal(document.documentElement.lang,'en')
  chooseLanguage('zh-CN')
  chooseLanguage('bad')
  assert.equal(document.documentElement.lang,'zh-CN')
  win.dispatchEvent(new CustomEvent('frock-language-sync',{detail:'en'}))
  assert.equal(document.documentElement.lang,'en')
  assert.deepEqual(sent,[{action:'interfaceLanguage',code:'zh-CN'}])
})
