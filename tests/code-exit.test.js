import test from 'node:test'
import assert from 'node:assert/strict'
import {EditorState,Transaction} from '@codemirror/state'
import {markdownLanguage} from '@codemirror/lang-markdown'
import {history,redo,undo} from '@codemirror/commands'
import {afterFence,fenceAt,fenceCompletion,liveFenceBoundary} from '../src/liveCommands.js'
import {codeExitState,noteBody,clearEmptyLine,downFromClosingLine,writeBelowCode} from '../src/codeExit.js'

const code='前文\n\n```python\nx = 1\n```'
function editor(doc,anchor=0,readOnly=false){
  let state=EditorState.create({doc,selection:{anchor},
    extensions:[markdownLanguage,history(),codeExitState,liveFenceBoundary,fenceCompletion,EditorState.readOnly.of(readOnly)]})
  return {
    get state(){return state},
    get text(){return noteBody(state)},
    get pos(){return state.selection.main.head},
    focus(){},
    dispatch(tr){state=tr.state||state.update(tr).state},
    write(text,userEvent='input.type'){state=state.update(state.replaceSelection(text),{userEvent}).state}
  }
}

test('反复点击文末代码框下方不会写入空行，输入正文、撤销、重做均保留原始围栏',()=>{
  for(const block of [code,'~~~mermaid\nflowchart LR\n A --> B\n~~~','````md\n```\n````','```\n```']){
    for(const ending of ['','\n','\n\n']){
      const original=block+ending
      const view=editor(original)
      assert.ok(writeBelowCode(view))
      assert.ok(writeBelowCode(view))
      assert.equal(view.text,original)
      assert.equal(view.pos,block.length+Math.max(1,ending.length))
      assert.equal(fenceAt(view.state,view.pos),null)
      assert.equal(undo(view),false)
      view.write('继续写正文')
      const written=block+(ending||'\n')+'继续写正文'
      assert.equal(view.text,written)
      assert.ok(undo(view))
      assert.equal(view.text,original)
      assert.ok(redo(view))
      assert.equal(view.text,written)
    }
  }
})

test('点击之后可改写前文、切换源码或整篇替换，保留用户实际输入的换行',()=>{
  const view=editor(code)
  writeBelowCode(view)
  view.dispatch({selection:{anchor:0}})
  view.write('补充')
  assert.equal(view.text,'补充'+code)
  clearEmptyLine(view)
  assert.equal(view.state.doc.toString(),'补充'+code)
  writeBelowCode(view)
  view.dispatch({selection:{anchor:0,head:view.state.doc.length}})
  view.write('替换内容\n','input.paste')
  assert.equal(view.text,'替换内容\n')
  view.dispatch({changes:{from:0,to:view.state.doc.length,insert:code},annotations:Transaction.remote.of(true)})
  writeBelowCode(view)
  view.write('第一段\n\n第二段\n','input.paste')
  assert.equal(view.text,code+'\n第一段\n\n第二段\n')
})

test('撤销正文后切换到源码，再重做不会把文字粘到代码结束标记上',()=>{
  const view=editor(code)
  writeBelowCode(view)
  view.write('正文')
  assert.ok(undo(view))
  clearEmptyLine(view)
  assert.equal(view.text,code)
  assert.ok(redo(view))
  assert.equal(view.text,code+'\n正文')
})

test('仅文末结束标记上的下方向键进入新正文，代码内的下方向键保留默认行为',()=>{
  const view=editor(code,code.indexOf('x'))
  assert.equal(downFromClosingLine(view),false)
  view.dispatch({selection:{anchor:code.length}})
  assert.ok(downFromClosingLine(view))
  assert.equal(downFromClosingLine(view),false)
  view.write('正文')
  assert.equal(view.text,code+'\n正文')
})

test('代码框下方的入口优先使用已有空行，不覆盖相邻段落或第二个代码框',()=>{
  for(const next of ['下一段','```js\nx\n```']){
    for(const gap of ['\n','\n\n']){
      const view=editor(code+gap+next)
      assert.ok(afterFence(view,code.length))
      assert.equal(fenceAt(view.state,view.pos),null)
      view.write('中间段落')
      assert.equal(view.text,code+'\n中间段落\n'+next)
    }
  }
})

test('点击空白不会擅自补全未关闭的代码框，也不会修改只读文档或打断输入法',()=>{
  const composing=editor(code)
  composing.composing=true
  for(const view of [editor('普通正文'),editor('```js\nx'),editor(code,0,true),composing]){
    const before=view.state
    assert.equal(writeBelowCode(view),false)
    assert.equal(view.state,before)
  }
})
