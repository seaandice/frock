import test from 'node:test'
import assert from 'node:assert/strict'
import {EditorState} from '@codemirror/state'
import {history,undo,redo} from '@codemirror/commands'
import {markdownLanguage} from '@codemirror/lang-markdown'
import {removeCanvasEmbed,canvasReference} from '../src/liveCommands.js'

const path='白板/数字电路.md/半加器.logic.canvas'
const block='```canvas\n'+path+'\n```'
function editor(doc,locked=false){
  let state=EditorState.create({doc,extensions:[history(),markdownLanguage,EditorState.readOnly.of(locked)]})
  return {get state(){return state},get text(){return state.doc.toString()},focus(){},
    dispatch(tr){state=tr.state||state.update(tr).state}}
}

test('同一画布重复内嵌时，仅移除点击处，撤销与重做保持相邻正文',()=>{
  const prefix='😀\n\n'+block+'\n\n中间正文\n\n',source=prefix+block+'\n\n末尾'
  const view=editor(source)
  const from=prefix.length
  assert.ok(removeCanvasEmbed(view,from,from+block.length,path))
  assert.equal(view.text,prefix+'末尾')
  assert.ok(undo(view))
  assert.equal(view.text,source)
  assert.ok(redo(view))
  assert.equal(view.text,prefix+'末尾')
})

test('独立、首尾、紧邻段落和带缩进的画布块都能单次移除和恢复',()=>{
  for(const [pre,post,expected] of [
    ['','',''],['','\n\n正文','正文'],['正文\n\n','','正文'],
    ['前\n','\n后','前\n\n后'],['前\n\n  ','\n\n后','前\n\n后'],
    ['标题\n\n','\n\n'+block,'标题\n\n'+block]
  ]){
    const original=pre+block+post,view=editor(original)
    assert.ok(removeCanvasEmbed(view,pre.length,pre.length+block.length,path))
    assert.equal(view.text,expected)
    assert.ok(undo(view))
    assert.equal(view.text,original)
  }
})

test('只读、输入法组合中、源码已变化或示例里的伪引用都不能移除',()=>{
  assert.equal(canvasReference(block),path)
  assert.equal(canvasReference(block+'文字'),undefined)
  const view=editor(block)
  assert.equal(removeCanvasEmbed(editor(block,true),0,block.length,path),false)
  view.composing=true
  assert.equal(removeCanvasEmbed(view,0,block.length,path),false)
  view.composing=false
  assert.equal(removeCanvasEmbed(view,0,block.length,'另一个.canvas'),false)
  assert.equal(removeCanvasEmbed(view,0,block.length+2,path),false)
  assert.equal(view.text,block)
  const pre='````md\n',example=editor(pre+block+'\n````')
  assert.equal(removeCanvasEmbed(example,pre.length,pre.length+block.length,path),false)
})
