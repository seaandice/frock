import test from 'node:test'
import assert from 'node:assert/strict'
import {EditorState} from '@codemirror/state'
import {syntaxTree} from '@codemirror/language'
import {markdownLanguage} from '@codemirror/lang-markdown'
import {diagramSource} from '../src/mermaidSource.js'

globalThis.window=new EventTarget()
const {codePanel,codeFoldKey,isCodeFolded,setCodeFolded}=await import('../src/codeFolds.js')
const {remember,recall}=await import('../src/readingPosition.js')
test.after(()=>{delete globalThis.window})

function panels(doc){
  const state=EditorState.create({doc,extensions:[markdownLanguage]})
  const seen=new Map(),result=[]
  syntaxTree(state).iterate({enter({name,node}){
    if(name!=='FencedCode'&&name!=='CodeBlock')return
    const panel=codePanel(state,node,seen)
    if(panel)result.push({...panel,preview:diagramSource(state,node)})
    return false
  }})
  return result
}
const python='```python\nprint(1)\n\nprint(2)\n```'
const graph='~~~mermaid\nflowchart LR\n  A --> B\n~~~'
test('fold only a complete code panel, preserving neighboring Markdown and the Mermaid preview',()=>{
  const doc='前文\n\n'+python+'\n\n'+graph+'\n\n正文\n\n```js\nx\n不能收起的末段'
  const entries=panels(doc)
  assert.equal(entries.length,2)
  assert.deepEqual(entries.map(p=>doc.slice(p.from,p.to)),[python,graph])
  assert.deepEqual(entries.map(p=>p.lines),[3,2])
  assert.equal(entries[1].preview,'flowchart LR\n  A --> B')
  assert.equal(entries[0].key,codeFoldKey('Python extra','print(1)\r\n\r\nprint(2)',new Map()))
})
test('file and duplicate block folds stay independent when earlier prose or unrelated code changes',()=>{
  const note='notes/read.md'
  const [a,b]=panels(python+'\n\n'+python)
  assert.notEqual(a.key,b.key)
  remember(note,{foldedDiagrams:[1],cursor:7})
  setCodeFolded(note,b.key,true)
  const [other,first,second]=panels('# 标题\n\n'+graph+'\n\n'+python+'\n\n'+python)
  assert.equal(isCodeFolded(note,other.key),false)
  assert.equal(isCodeFolded(note,first.key),false)
  assert.equal(isCodeFolded(note,second.key),true)
  assert.equal(isCodeFolded('notes/other.md',second.key),false)
  assert.equal(JSON.stringify(recall(note)).includes('print'),false)
  setCodeFolded(note,second.key,false)
  assert.deepEqual(recall(note),{foldedDiagrams:[1],cursor:7,foldedCode:[]})
})
test('handle empty and longer fences, literal nested examples and indented code',()=>{
  const entries=panels('```\n```\n\n````markdown\n'+python+'\n````\n\n    x = 1\n    y = 2')
  assert.deepEqual(entries.map(p=>[p.lines,p.language]),[[0,''],[5,'markdown'],[2,'']])
})
