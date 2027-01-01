import test from 'node:test'
import assert from 'node:assert/strict'
import {Schema} from '@milkdown/kit/prose/model'
import {EditorState,TextSelection} from '@milkdown/kit/prose/state'
import {history,undo,redo} from '@milkdown/kit/prose/history'
import {classicDraft,classicOpener} from '../src/classicFence.js'
import {richFenceRule} from '../src/richFence.js'
import {blocks,codeInsertion} from '../src/mogeText.js'

test('经典模式输入围栏时自动保存也保留光标右边的原文，输入语言不挤走后文',()=>{
  const tail='下一行 **重点**\n继续学习'
  for(const prefix of ['```','```py','```python','~~~js']){
    const value=prefix+tail
    const {raw,closingAt,closing}=classicDraft(value,prefix.length)
    assert.equal(closingAt,prefix.length)
    assert.equal(raw.slice(0,closingAt)+raw.slice(closingAt+closing.length),value)
    const parts=blocks(raw)
    assert.deepEqual(parts.map(p=>p.type),['code','paragraph'])
    assert.ok(parts[0].fence.closed)
    assert.equal(parts[0].fence.body,'')
    assert.equal(parts[1].raw,tail)
  }
  for(const raw of ['正文 `行内`','```js\nx\n```\n\n后文','~~删除线~~'])
    assert.equal(classicDraft(raw,3).raw,raw)
})

test('经典模式在当前段内回车仅转换围栏，保留行内样式、后段与后续代码块',()=>{
  for(const mark of ['```python','  ```python','···python','｀｀｀python','~~~python']){
    const before='第一行\n'+mark
    const after='**日期** `行内`\n下一行'
    const suffix='\n\n```js\nx\n```\n\n末尾'
    const {left,raw,right}=classicOpener(before+after,before.length)
    assert.equal(right,after)
    const next=codeInsertion(left,raw,right+suffix)
    assert.ok(next.original.endsWith(after+suffix))
    assert.equal(next.code.info,'python')
    assert.equal(next.code.body,'')
    assert.deepEqual(blocks(next.original).map(b=>b.type),['paragraph','code','paragraph','code','paragraph'])
  }
  assert.ok(!classicOpener('随笔```',5))
  assert.ok(!classicOpener('```\n示例\n```',3))
  assert.ok(!classicOpener('```\n示例\n```',10))
})

const schema=new Schema({nodes:{
  doc:{content:'block+'},text:{group:'inline'},paragraph:{group:'block',content:'inline*'},
  code_block:{group:'block',content:'text*',code:true,attrs:{language:{default:''}}},
  image:{group:'inline',inline:true,attrs:{src:{}}}
},marks:{strong:{}}})
const paragraph=(...args)=>schema.node('paragraph',null,args)

test('增强模式输入围栏保留同段文字、样式、图片及后文，转换可单独撤销重做',()=>{
  const rule=richFenceRule()
  for(const prefix of ['```','```python','```c++','~~~python','···js']){
    const tail=[schema.text('后文',[schema.mark('strong')]),schema.node('image',{src:'p.png'})]
    const body=paragraph(schema.text(prefix),...tail)
    const end=paragraph(schema.text('结尾'))
    const doc=schema.node('doc',null,[body,end])
    const pos=1+prefix.length
    let state=EditorState.create({doc,selection:TextSelection.create(doc,pos),plugins:[history()]})
    const match=rule.match.exec(prefix+'\n')
    const tr=rule.handler(state,match,1,pos)
    const dispatch=tr=>{state=state.apply(tr)}
    dispatch(tr)
    const after=state.doc
    assert.equal(after.firstChild.type.name,'code_block')
    assert.equal(after.firstChild.textContent,'')
    assert.equal(after.firstChild.attrs.language,prefix.slice(3))
    assert.ok(after.child(1).eq(paragraph(...tail)))
    assert.ok(after.child(2).eq(end))
    assert.equal(state.selection.head,1)
    assert.ok(undo(state,dispatch))
    assert.ok(state.doc.eq(doc))
    assert.ok(redo(state,dispatch))
    assert.ok(state.doc.eq(after))
  }
  assert.equal(rule.match.exec('hello ```\n'),null)
})

