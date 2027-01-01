import test from 'node:test'
import assert from 'node:assert/strict'
import {EditorState} from '@codemirror/state'
import {selectSelectionMatches} from '@codemirror/search'
import {markdownLanguage} from '@codemirror/lang-markdown'
import {history,undo,redo,selectAll,deleteCharBackward} from '@codemirror/commands'
import {blocks,updateCell} from '../src/mogeText.js'
import {codeRange,enter,backspace,tab,format,afterFence,codeBlock,toggleTask,unwrapPaste} from '../src/liveCommands.js'
import {searchBoard,arrangeFlow,visibleCards} from '../src/boardStudio.js'

function editor(doc,anchor=doc.length,head=anchor){
  let state=EditorState.create({doc,selection:{anchor,head},extensions:[EditorState.allowMultipleSelections.of(true),history(),markdownLanguage,EditorState.tabSize.of(2)]})
  return {get state(){return state},focus(){},get value(){return state.doc.toString()},
    dispatch(t){state=t.state||state.update(t).state}}
}
const prefs={autoList:true,autoFence:true}
test('整篇笔记全选删除，一次撤销恢复原文、重做仍为空',()=>{
  const text='# 标题\n\n- [x] 中文\n\n```js\nconst a = 2\n```\n\n|列|\n|---|\n|值|\n\n😀'
  const v=editor(text)
  selectAll(v);deleteCharBackward(v);assert.equal(v.value,'')
  undo(v);assert.equal(v.value,text);redo(v);assert.equal(v.value,'')
})
test('删除跨标题、空行和列表时只影响所选范围',()=>{
  const v=editor('起始\n\n### 标题\n- 列表\n结尾',2,16)
  const original=v.value
  deleteCharBackward(v)
  assert.equal(v.value,original.slice(0,2)+original.slice(16))
  undo(v);assert.equal(v.value,original)
})
test('短横线和序号自动延续、空项可退出',()=>{
  for(const [line,next] of [['- 列表','- '],['10. 条目','11. '],['- [x] 复核','- [ ] '],['> 观点','> ']]){
    const v=editor(line)
    enter(v,prefs);assert.equal(v.value,line+'\n'+next)
    enter(v,prefs);assert.ok(!v.value.endsWith(next))
  }
})
test('代码围栏键入语言后补全，代码内不续写列表',()=>{
  const v=editor('```python')
  enter(v,prefs);assert.equal(v.value,'```python\n\n```')
  assert.equal(v.state.selection.main.head,10)
  const code=editor('```python\n- data\n```',16)
  enter(code,prefs);assert.equal(code.value,'```python\n- data\n\n```')
  assert.ok(afterFence(code));assert.equal(code.value,'```python\n- data\n\n```\n\n')
})
test('已闭合围栏不会重复补齐，关闭自动列表后普通换行',()=>{
  const v=editor('```js\nx\n```',5)
  enter(v,prefs)
  assert.equal(v.value.match(/```/g).length,2)
  const t=editor('- hello')
  enter(t,{...prefs,autoList:false});assert.equal(t.value,'- hello\n')
})
test('代码缩进、选中包含围栏的代码并安全包裹',()=>{
  const v=editor('```py\nvalue\n```',6)
  tab(v);assert.equal(v.value,'```py\n  value\n```')
  tab(v,true);assert.equal(v.value,'```py\nvalue\n```')
  selectAll(v);codeBlock(v);assert.ok(v.value.startsWith('````\n```py'))
})
test('任务切换只替换一个字符，代码保持原样',()=>{
  const t=editor('> - [x] 已完成')
  toggleTask(t);assert.equal(t.value,'> - [ ] 已完成')
  const v=editor('```\n- [x] 已完成\n```',9)
  assert.equal(toggleTask(v),false)
})
test('格式命令支持中文，撤销后还原选择',()=>{
  const v=editor('😀中文',2,4)
  format(v,'bold');assert.equal(v.value,'😀**中文**')
  undo(v);assert.equal(v.value,'😀中文')
  assert.equal(v.state.selection.main.from,2)
})
test('只移除一层明确的 Markdown 外包装',()=>{
  assert.equal(unwrapPaste('````md\n```js\nfoo\n```\n````'),'```js\nfoo\n```')
  assert.equal(unwrapPaste('```js\nfoo\n```'),'```js\nfoo\n```')
})
const nodes=['甲','乙','丙','丁'].map((text,i)=>({id:String(i),type:'text',text,width:100+20*i,height:100+i*40,x:2*i,y:3*i,unknown:{data:5}}))
const edges=[['0','1'],['1','2'],['2','0']].map(([fromNode,toNode])=>({fromNode,toNode,label:'研究'}))
test('画布分层支持环路，尺寸不一的节点互不覆盖，未选中节点不动',()=>{
  const arranged=arrangeFlow(nodes,edges,new Set(['0','1','2']))
  assert.ok(arranged[1].x>arranged[0].x+nodes[0].width)
  assert.ok(arranged[2].x>arranged[1].x+nodes[1].width)
  assert.equal(arranged[3],nodes[3])
  assert.equal(arranged[1].unknown,nodes[1].unknown)
  assert.deepEqual(nodes.map(n=>n.x),[0,2,4,6])
})
test('搜索涵盖连线、卡片、方块与分组注释并保留原顺序',()=>{
  assert.equal(searchBoard(nodes,edges,'研究 乙')[0].node.id,'1')
  assert.deepEqual(searchBoard(nodes,edges,'研究').map(n=>n.title),['甲','乙','丙'])
  assert.equal(searchBoard([{moyuBlocks:[{text:'xyz'}]}],[],'XYZ').length,1)
  assert.equal(searchBoard([{moyuNote:{text:'计划'}}],[],'计划').length,1)
})
test('单行代码有选区时按 Tab 保留原文',()=>{
  const v=editor('~~~js\nlet n = 1\n~~~',6,9)
  tab(v)
  assert.equal(v.value,'~~~js\n  let n = 1\n~~~')
  undo(v)
  assert.equal(v.value,'~~~js\nlet n = 1\n~~~')
})
test('复制代码范围不包括围栏，支持未闭合、多行和空内容',()=>{
  for(const [raw,body] of [['~~~python\nlet x\n~~~','let x'],['~~~js\nx\ny\n~~~','x\ny'],['~~~\n~~~',''],['~~~\ntext','text']]){
    const v=editor(raw)
    const range=codeRange(v.state,3)
    assert.equal(v.value.slice(range.from,range.to),body)
  }
})
test('编辑单个单元格不改动邻格、分隔线或原始对齐',()=>{
  const raw='| x  |  B  | C |\n|:-----| :---: | ---:|\n|甲\\|乙|值|  **a** |'
  const table=blocks('## 测试\n\n'+raw)[1]
  assert.equal(updateCell(table,1,1,'测|试'),raw.replace('值','测\\|试'))
  assert.equal(updateCell(blocks(raw.replace('值',''))[0],1,1,'新'),raw.replace('值','新'))
})
test('退格清空空白列表项，但不改动代码里的短横线',()=>{
  const v=editor('- [ ] ')
  assert.equal(backspace(v),true)
  assert.equal(v.value,'')
  const code=editor('~~~\n- \n~~~',6)
  assert.equal(backspace(code),false)
})
test('多处相同文字一次删除，撤销时恢复全部选区',()=>{
  const raw='标题 甲\n\n- 甲\n\n> 甲'
  const v=editor(raw,3,4)
  selectSelectionMatches(v)
  assert.equal(v.state.selection.ranges.length,3)
  deleteCharBackward(v)
  assert.equal(v.value,raw.replaceAll('甲',''))
  undo(v)
  assert.equal(v.value,raw)
  assert.equal(v.state.selection.ranges.length,3)
})
test('大画布随视口取卡片，保留跨界分组及正在输入的离屏卡片',()=>{
  const cards=Array.from({length:2000},(_,i)=>({id:i,x:i*400,y:0,width:240,height:120}))
  cards.push({id:'group',type:'group',x:-2000,y:-500,width:10000,height:1600})
  const screen={width:1100,height:740}
  const drawn=visibleCards(cards,{x:0,y:100,k:1},screen,new Set([1999]))
  assert.ok(drawn.length<10)
  assert.ok(drawn.some(c=>c.id===1999))
  assert.ok(drawn.some(c=>c.id==='group'))
  const moved=visibleCards(cards,{x:-8000,y:70,k:2},screen,new Set())
  assert.ok(moved.some(c=>c.id===10))
  assert.ok(!moved.some(c=>c.id===0))
  assert.equal(cards.length,2001)
})
