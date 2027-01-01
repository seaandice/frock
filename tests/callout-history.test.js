import test from 'node:test'
import assert from 'node:assert/strict'
import {EditorState} from '@codemirror/state'
import {history,undo,redo} from '@codemirror/commands'
import {calloutHistory,calloutItems,updateCallouts} from '../src/calloutState.js'
import {readCallouts,writeCallouts} from '../src/calloutData.js'

const doc='输入 A\n\n输出 S'
const item={id:'half-adder',from:0,to:2,kind:'wave',stroke:'#556677',fill:'#eeeeff',text:'A 和 B',align:'right'}
function setup(initial=[]){
  const v={
    dom:{isConnected:true},
    state:EditorState.create({doc,selection:{anchor:0,head:2},extensions:[history(),calloutHistory(initial)]}),
    dispatch:tr=>{v.state=tr.state||v.state.update(tr).state},
    items:()=>v.state.field(calloutItems),
    save:()=>writeCallouts(v.state.doc.toString(),v.items())
  }
  return v
}
test('批注保存和删除与正文共用撤销和重做，保存后不保留选区',()=>{
  const v=setup()
  assert.equal(updateCallouts(v,[item]),true)
  assert.ok(v.state.selection.main.empty)
  const raw=v.save()
  assert.deepEqual(readCallouts(raw),{body:doc,items:[item]})
  updateCallouts(v,[{...item,text:'说明',kind:'box'}])
  updateCallouts(v,[])
  assert.equal(v.save(),doc)
  assert.ok(undo(v))
  assert.equal(v.items()[0].text,'说明')
  assert.ok(undo(v))
  assert.equal(v.save(),raw)
  assert.ok(undo(v))
  assert.equal(v.save(),doc)
  assert.ok(redo(v))
  assert.equal(v.save(),raw)
})

test('撤销连续输入、删除目标和全文删除能精确还原标注位置',()=>{
  const linked={...item,text:'',target:{from:6,to:8}}
  const v=setup([linked]),before=v.save()
  for(const pos of [1,2,3])v.dispatch({changes:{from:pos,insert:'x'},userEvent:'input.type'})
  assert.deepEqual(v.items()[0].target,{from:9,to:11})
  const after=v.save()
  assert.ok(undo(v))
  assert.equal(v.save(),before)
  assert.ok(redo(v))
  assert.equal(v.save(),after)
  v.dispatch({changes:{from:9,to:11},userEvent:'delete.selection'})
  assert.deepEqual(v.items(),[])
  assert.ok(undo(v))
  assert.equal(v.save(),after)
  v.dispatch({changes:{from:0,to:v.state.doc.length},userEvent:'delete.selection'})
  assert.equal(v.save(),'')
  assert.ok(undo(v))
  assert.equal(v.save(),after)
})

test('不可写和失效的编辑器不会产生批注',()=>{
  const v=setup()
  v.dom.isConnected=false
  assert.equal(updateCallouts(v,[item]),false)
  v.dom.isConnected=true
  v.composing=true
  assert.equal(updateCallouts(v,[item]),false)
  assert.equal(v.save(),doc)
})

