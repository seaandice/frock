import test from 'node:test'
import assert from 'node:assert/strict'
import {EditorState} from '@codemirror/state'
import {history,undo,redo} from '@codemirror/commands'
import {markdownLanguage} from '@codemirror/lang-markdown'
import {removeLiveTable} from '../src/liveCommands.js'
import {classicTableRemoval} from '../src/tableRemoval.js'
import {blocks} from '../src/mogeText.js'

const table='| A | B |\n| --- | --- |\n| 输入 | 结果 |'
const uuid='a'.repeat(32),id='table-'+uuid
const marker='<!-- moge:table='+uuid+' -->'
const link='[结果](note.cells/'+id+'/结果.md)'
function editor(doc,readOnly=false){
  let state=EditorState.create({doc,extensions:[history(),markdownLanguage,EditorState.readOnly.of(readOnly)]})
  return {get state(){return state},get text(){return state.doc.toString()},focus(){},
    dispatch(tr){state=tr.state||state.update(tr).state}}
}

function checkRemoval(before,raw,after,expected,tableId){
  const doc=before+raw+after,from=before.length,view=editor(doc)
  assert.ok(removeLiveTable(view,from,from+raw.length,raw,tableId))
  assert.equal(view.text,expected)
  assert.ok(undo(view))
  assert.equal(view.text,doc)
  assert.ok(redo(view))
  assert.equal(view.text,expected)
  for(const eol of ['\n','\r\n']){
    const convert=s=>s.replaceAll('\n',eol)
    const text=convert(doc),start=convert(before).length
    const block=blocks(text).find(b=>b.start===start)
    const range=classicTableRemoval(text,start,block)
    assert.equal(text.slice(0,range.from)+text.slice(range.to),convert(expected))
  }
}

test('删除表格只处理本段分隔符，保留相邻正文、缩进、额外空行及文件末尾换行',()=>{
  for(const [pre,post,expected] of [
    ['','',''],['','\n',''],['','\n\n后文','后文'],['前文\n\n','','前文'],
    ['前文\n\n','\n','前文\n'],['前文\n','\n# 后文','前文\n\n# 后文'],
    ['段落😀\n\n  ','\n\n  后文','段落😀\n\n  后文'],
    ['甲\n\n\n','\n\n\n乙','甲\n\n\n\n乙'],
    [table+'\n\n','\n\n'+table,table+'\n\n'+table]
  ])checkRemoval(pre,table,post,expected)
  checkRemoval('','| A | B |\n| --- | --- |','\n\n正文','正文')
})

test('删除附带子文档的表格，仅移除所属标记，保留其他地方的链接和行内注释',()=>{
  const linked=table.replace('结果',link)
  checkRemoval(link+'\n\n'+marker+'\n\n',linked,'\n\n正文',link+'\n\n正文',id)
  checkRemoval(marker+'\n'.repeat(120),linked,'','',id)
  checkRemoval('段落 '+marker+'\n\n',table,'\n\n正文','段落 '+marker+'\n\n正文')
})

test('修改单元格后删除，撤销一步恢复最新内容，第二步才撤销单元格修改',()=>{
  const view=editor(table)
  view.dispatch({changes:{from:0,to:table.length,insert:table.replace('结果','新结果')},userEvent:'input.table'})
  const changed=view.text
  assert.equal(removeLiveTable(view,0,table.length,table),false)
  assert.equal(classicTableRemoval(changed,0,blocks(table)[0]),null)
  assert.ok(removeLiveTable(view,0,changed.length,changed))
  assert.equal(view.text,'')
  assert.ok(undo(view))
  assert.equal(view.text,changed)
  assert.ok(undo(view))
  assert.equal(view.text,table)
})

test('只读、输入法组合中、标记变化、源码片段和代码示例禁止删除',()=>{
  const view=editor(table)
  assert.equal(removeLiveTable(editor(table,true),0,table.length,table),false)
  view.composing=true
  assert.equal(removeLiveTable(view,0,table.length,table),false)
  view.composing=false
  assert.equal(removeLiveTable(view,0,table.length,table,id),false)
  const partial=table.slice(0,table.lastIndexOf('\n'))
  assert.equal(removeLiveTable(view,0,partial.length,partial),false)
  assert.equal(view.text,table)
  const pre='```md\n',doc=pre+table+'\n```'
  assert.equal(removeLiveTable(editor(doc),pre.length,pre.length+table.length,table),false)
  assert.equal(classicTableRemoval(doc,pre.length,blocks(table)[0]),null)
})
