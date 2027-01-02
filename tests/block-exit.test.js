import test from 'node:test'
import assert from 'node:assert/strict'
import {EditorState} from '@codemirror/state'
import {markdownLanguage} from '@codemirror/lang-markdown'
import {syntaxTree} from '@codemirror/language'
import {history,undo,redo,deleteCharBackward} from '@codemirror/commands'
import {clearEmptyLine,codeExitState,exitTable,leaveBlock,noteBody,tableBoundary} from '../src/codeExit.js'
import {fenceCompletion,liveFenceBoundary,tableMarker} from '../src/liveCommands.js'

const table='| 列一 | 列二 |\n| --- | --- |\n| 甲 | 乙 |'
const marker='<!-- moge:table='+'a'.repeat(32)+' -->\n\n'
function open(doc,readOnly=false){
  let state=EditorState.create({doc,extensions:[markdownLanguage,codeExitState,history(),tableBoundary,
    liveFenceBoundary,fenceCompletion,EditorState.readOnly.of(readOnly)]})
  const view={get state(){return state},get text(){return noteBody(state)},
    get pos(){return state.selection.main.head},
    get tables(){return syntaxTree(state).topNode.getChildren('Table')},
    exit(dir,index=0){
      const node=view.tables[index]
      return exitTable(view,node.from,node.to,dir)
    },
    focus(){},
    dispatch(tr){state=tr.state||state.update(tr).state},
    go(anchor,head=anchor){view.dispatch({selection:{anchor,head}})},
    write(value,userEvent='input.type'){state=state.update(state.replaceSelection(value),{userEvent}).state}}
  return view
}

test('表格末行退出保留 Markdown 分隔行，重复点击、输入、撤销、重做都不吞正文',()=>{
  for(const suffix of ['','\n','\n\n','\n\n\n','\n\n原文','\n# 标题','\n\n'+table]){
    const raw=table+suffix,v=open(raw)
    for(let i=0;i<3;i++)assert.ok(v.exit(1))
    assert.equal(v.text,raw)
    assert.equal(v.pos,table.length+2)
    assert.equal(undo(v),false)
    v.write('新的内容')
    const saved=v.text
    assert.ok(saved.startsWith(table+'\n\n新的内容'))
    if(suffix.trim())assert.equal(saved,table+'\n\n新的内容\n\n'+suffix.trim())
    assert.equal(v.tables[0].to,table.length)
    assert.equal(v.tables.length,suffix.includes(table)?2:1)
    assert.ok(saved.endsWith(suffix.trim()))
    assert.ok(undo(v))
    assert.equal(v.text,raw)
    assert.ok(redo(v))
    assert.equal(v.text,saved)
  }
})

test('表头上方可插入正文，不把内容写入关联文档的隐藏标记与表格之间',()=>{
  for(const prefix of ['','前文\n','前文\n\n',marker,'前文\n\n'+marker]){
    const raw=prefix+table,v=open(raw)
    assert.ok(v.exit(-1))
    assert.ok(v.exit(-1))
    assert.equal(v.text,raw)
    v.write('上方正文')
    assert.ok(v.text.includes('上方正文\n'))
    if(!prefix)assert.equal(v.text,'上方正文\n\n'+table)
    assert.ok(v.text.endsWith(prefix.includes(marker)?marker+table:table))
    if(prefix.includes(marker))assert.equal(tableMarker(v.state,v.tables[0]).id,'table-'+'a'.repeat(32))
    assert.ok(undo(v))
    assert.equal(v.text,raw)
  }
})

test('表格上下反复切换和改写单元格不会留下多余的临时空行',()=>{
  const v=open(table)
  for(const direction of [1,-1,1,-1,1]){v.exit(direction);assert.equal(v.text,table)}
  const edited=table.replace('乙','乙更新')
  v.dispatch({changes:{from:0,to:table.length,insert:edited},userEvent:'input.table'})
  assert.equal(v.text,edited)
  v.exit(1)
  v.write('下方正文','input.paste')
  assert.equal(v.text,edited+'\n\n下方正文')
})

test('恢复到分隔行后直接打字、输入法提交或粘贴仍在表格外，退格不会把下一段并入表格',()=>{
  for(const event of ['input.type','input.type.compose','input.paste']){
    const raw=table+'\n\n下文',v=open(raw)
    v.go(table.length+1)
    v.write('输入',event)
    assert.equal(v.text,table+'\n\n输入\n下文')
    assert.equal(v.pos,table.length+4)
    assert.equal(v.tables[0].to,table.length)
    undo(v)
    assert.equal(v.text,raw)
    v.go(table.length+2)
    deleteCharBackward(v)
    assert.equal(v.text,raw)
  }
})

test('独立公式、图片、分割线和围栏末尾支持下移，普通段落和未闭合围栏保持默认导航',()=>{
  for(const block of ['$$\nx^2\n$$','$$a+b$$','![图片](a.png)','---','```canvas\na.canvas\n```','~~~mermaid\ngraph TD\n~~~']){
    const v=open(block)
    v.go(block.length)
    assert.ok(leaveBlock(v,1),block)
    assert.equal(v.text,block)
    v.write('正文')
    assert.equal(v.text,block+'\n正文')
  }
  for(const doc of ['段落','段落 ![图](a.png)','```js\nlet x=0']){
    const v=open(doc)
    v.go(doc.length)
    assert.equal(leaveBlock(v,1),false)
  }
})

test('只读、组合输入、过期表格坐标不会移动，源码视图不保留未使用的临时行',()=>{
  const v=open(table)
  assert.equal(open(table,true).exit(1),false)
  v.composing=true
  assert.equal(v.exit(1),false)
  v.composing=false
  assert.equal(exitTable(v,0,table.length+1,1),false)
  assert.equal(exitTable(v,1,table.length,1),false)
  v.exit(-1)
  clearEmptyLine(v)
  assert.equal(v.state.doc.toString(),table)
})
