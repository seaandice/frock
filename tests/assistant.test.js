import test from 'node:test'
import assert from 'node:assert/strict'
import {EditorState} from '@codemirror/state'
import {history,undo} from '@codemirror/commands'
import {replace} from '../src/liveCommands.js'
import {applyPlan} from '../src/ai/canvasPlan.js'
import {boardSource,checkedPlan,makeChange,matchesChange,messagesFor,noteSource,planText,
  recentTurns,reverseChange,sourceCurrent,sourceRange} from '../src/ai/assistant.js'

const note = {key:'/tmp/private/x.md', name:'测试.md', text:'首行\n同一段\n同一段\n尾行'}
const quote = noteSource({...note,selection:sourceRange(note.text,7,10)},'selection')
const board = {nodes:['甲','乙'].map((text,i)=>({type:'text',id:'a'+i,text,width:220,height:150,x:i*300,y:i*100})),edges:[]}
const cards = boardSource(board,new Set(['a0']))

test('无引用时只发送问题，选中文字时不发送笔记标题、文件路径或相邻段落',()=>{
  const ask={question:'解释一下',task:'explain',modelKey:'m'}
  const input=JSON.stringify(messagesFor(ask,[]))
  assert.doesNotMatch(input,/首行|同一段|测试\.md|private/)
  const data=messagesFor({...ask,source:quote},[])
  assert.equal(data.length,2)
  assert.ok(data[1].content.endsWith('同一段'))
  assert.doesNotMatch(JSON.stringify(data),/首行|尾行|测试\.md|private/)
  assert.equal(noteSource(note,'selection'),null)
  assert.equal(noteSource(note,'note').text,note.text)
})

test('历史仅含同一模型最近四轮成功问答，原始附件不再重复发送',()=>{
  const turns=Array.from({length:7},(_,i)=>({caption:'第'+i+'题',reply:'第'+i+'答',modelKey:'m',source:quote}))
  turns.push({caption:'不应发出',modelKey:'m',stopped:true},{caption:'其他模型',reply:'另一个回答',modelKey:'z'})
  const output=messagesFor({question:'继续',modelKey:'m'},turns)
  assert.equal(recentTurns(turns,'m').length,4)
  assert.equal(output.length,10)
  assert.equal(output[1].content,'第3题')
  assert.doesNotMatch(JSON.stringify(output),/不应发出|另一个回答|同一段|第2题/)
  assert.equal(messagesFor({question:'继续',modelKey:'k'},turns).length,2)
})

test('只替换有原文偏移的选区，文字重复也不会改错位置',()=>{
  const change=makeChange(note,'新段落',quote.range)
  assert.equal(change.after,'首行\n同一段\n新段落\n尾行')
  assert.ok(matchesChange(note,change))
  assert.ok(matchesChange({...note,text:change.after},reverseChange(change)))
  assert.equal(reverseChange(change).after,note.text)
  assert.equal(makeChange(note,'新段落',{text:'同一段'}),null)
  assert.equal(makeChange(note,'新段落',{...quote.range,text:'不是原文'}),null)
  assert.equal(makeChange(note,'',quote.range),null)
  assert.equal(makeChange(note,'同一段',quote.range),null)
  assert.equal(sourceRange(note.text,3,3),null)
  assert.equal(sourceRange(note.text,-1,4),null)
})

test('切换文件、预览后有新输入、应用后继续编辑时，写入或撤销都被拦截',()=>{
  const change=makeChange(note,'文末')
  assert.equal(change.after,note.text+'\n\n文末')
  for (const other of [null,{...note,key:'y.md'},{...note,text:note.text+'编辑'}]) {
    assert.equal(matchesChange(other,change),false)
    assert.equal(sourceCurrent(quote,other),false)
  }
  assert.equal(matchesChange({...note,text:change.after+'新输入'},reverseChange(change)),false)
  assert.equal(sourceCurrent(cards,null,{...board}),false)
})

test('原始 CRLF、表情与换行在连续编辑和源码模式之间保持一致',()=>{
  const raw={...note,text:'a\r\n😃片段\r\n第二行\r\n'}
  const range=sourceRange(raw.text,3+1,10)
  assert.equal(range.text,'片段\r\n第二行')
  assert.equal(makeChange(raw,'一\n二',range).after,'a\r\n😃一\r\n二\r\n')
  assert.equal(makeChange(raw,'三').after,raw.text+'\r\n三')
  assert.equal(makeChange({...raw,text:''},'新笔记').after,'新笔记')
})

test('连续编辑器每次写入独立成一笔，原生撤销不影响上一笔输入',()=>{
  let state=EditorState.create({doc:note.text,extensions:[history()]})
  const view={get state(){return state},dispatch(tr){state=tr.state||state.update(tr).state},focus(){}}
  view.dispatch({changes:{from:state.doc.length,insert:'!'},userEvent:'input.type'})
  const edited={...note,text:state.doc.toString()}
  const change=makeChange(edited,'已整理',quote.range)
  assert.equal(replace(view,change.from,change.to,change.insert),true)
  assert.equal(state.doc.toString(),change.after)
  assert.ok(undo(view))
  assert.equal(state.doc.toString(),edited.text)
  assert.ok(undo(view))
  assert.equal(state.doc.toString(),note.text)
})

test('白板只提供指定的文字卡和分组，单项及总数上限与预览一致',()=>{
  const draw=messagesFor({task:'map',source:cards},[])
  assert.deepEqual(cards.rows.map(r=>r.id),['a0'])
  assert.doesNotMatch(JSON.stringify(draw),/乙/)
  assert.equal(boardSource(board,new Set()),null)
  const many={nodes:Array.from({length:74},(_,i)=>({...board.nodes[0],id:'n'+i,text:'文'.repeat(500)}))}
  assert.equal(boardSource(many).rows.length,60)
  assert.equal(boardSource(many).rows[0].text.length,240)
  assert.equal(boardSource({nodes:[{type:'file',file:'private'}]}),null)
})

test('只新增预览中能看到的卡片和连线，忽略越权、重复和悬空连线',()=>{
  const reply={nodes:[{id:'n1',title:'阅读',text:'读一章'},{id:'n2',text:'复习'}],
    edges:[['a0','n1'],['a0','n1'],['n1','n2'],['n1','a1'],['a1','a0'],['n1','n1'],['a0','unknown']].map(([from,to])=>({from,to}))}
  const plan=checkedPlan(JSON.stringify(reply),board,cards)
  assert.equal(plan.edges.length,2)
  assert.match(planText(plan,cards),/甲 → 阅读/)
  const {doc,added}=applyPlan(board,plan)
  assert.equal(added.nodes.length,2)
  assert.ok(added.nodes.every(node=>!node.moyuTask))
  const tasks=checkedPlan(JSON.stringify(reply),board,cards,'plan')
  assert.ok(applyPlan(board,tasks).added.nodes.every(node=>node.moyuTask))
  assert.equal(added.edges.length,plan.edges.length)
  assert.deepEqual(doc.nodes.slice(0,2),board.nodes)
  assert.equal(board.nodes.length,2)
  assert.equal(checkedPlan(JSON.stringify(reply),board,null).edges.length,1)
  assert.equal(checkedPlan('无有效方案',board,cards),null)
  assert.equal(checkedPlan('{"nodes":[{"id":"a0","text":"覆盖"}]}',board,cards),null)
  assert.equal(checkedPlan(JSON.stringify({nodes:Array.from({length:13},(_,i)=>({id:'z'+i,text:'x'}))}),board,cards),null)
})

