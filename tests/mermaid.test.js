import test from 'node:test'
import assert from 'node:assert/strict'
import {EditorState} from '@codemirror/state'
import {syntaxTree} from '@codemirror/language'
import {markdownLanguage} from '@codemirror/lang-markdown'
import {history,undo} from '@codemirror/commands'
import {diagramIssue,diagramSource} from '../src/mermaidSource.js'
import {insertDiagram,selectLiveRegion} from '../src/liveCommands.js'

const graph='flowchart LR\n  A[开始] --> B[完成]'
const example='```mermaid\n'+graph+'\n```'
function diagrams(doc){
  const state=EditorState.create({doc,extensions:[markdownLanguage]})
  const sources=[]
  syntaxTree(state).iterate({enter({name,node}){
    if(name!=='FencedCode')return
    const source=diagramSource(state,node)
    if(source!==null)sources.push(source)
    return false
  }})
  return sources
}
test('Mermaid uses complete fences including metadata, quoted blocks and identical consecutive graphs',()=>{
  assert.deepEqual(diagrams(example+'\n\n'+example),[graph,graph])
  assert.deepEqual(diagrams('~~~~ MeRmAid title\r\ngraph TD; A --> B\r\n~~~~  '),['graph TD; A --> B'])
  assert.deepEqual(diagrams('> ```mermaid\n> graph TD\n> A --> B\n> ```'),['graph TD\nA --> B'])
  assert.deepEqual(diagrams('- ```mermaid\n  graph TD\n  A --> B\n  ```'),['graph TD\nA --> B'])
  assert.deepEqual(diagrams('```{.mermaid}\n```'),[''])
})
test('incomplete Mermaid, plain code, and literal Markdown examples do not render',()=>{
  for(const text of [example.slice(0,-2),example.replace('mermaid','mermaidish'),example.replace('mermaid','js'),
    '````markdown\n'+example+'\n````','text `mermaid`'])assert.deepEqual(diagrams(text),[])
})
test('limit Mermaid configuration and size without blocking links drawn with three dashes',()=>{
  assert.equal(diagramIssue(''),'empty')
  assert.equal(diagramIssue('x'.repeat(12001)),'size')
  assert.equal(diagramIssue('%%{init: {}}%%\n'+graph),'config')
  assert.equal(diagramIssue('---\nconfig:\n---\n'+graph),'config')
  assert.equal(diagramIssue('graph LR\nA --- B'),null)
})
test('inserting a diagram from inside code keeps that block and its adjacent prose intact',()=>{
  for(const code of ['```js\nlet x = 1\n```\n\n下文','```js\nlet x = 1']){
    const doc='前文\n\n'+code
    let state=EditorState.create({doc,selection:{anchor:doc.indexOf('let')},extensions:[markdownLanguage,history()]})
    const view={get state(){return state},focus(){},dispatch(tr){state=tr.state||state.update(tr).state}}
    assert.ok(insertDiagram(view,example))
    assert.equal(state.doc.toString().replace(example+'\n\n',''),doc)
    assert.deepEqual(diagrams(state.doc.toString()),[graph])
    assert.ok(selectLiveRegion(view,false))
    const {from,to}=state.selection.main
    assert.equal(state.sliceDoc(from,to),graph)
    assert.ok(undo(view))
    assert.equal(state.doc.toString(),doc)
  }
})
