import test from 'node:test'
import assert from 'node:assert/strict'
import {EditorState} from '@codemirror/state'
import {history,undo,redo} from '@codemirror/commands'
import {markdownLanguage} from '@codemirror/lang-markdown'
import {unified} from 'unified'
import parse from 'remark-parse'
import gfm from 'remark-gfm'
import math from 'remark-math'
import {mathSpans} from '../src/mathSyntax.js'
import {formulaHTML} from '../src/mathRender.js'
import {remarkFormulas,remarkRichFormulas} from '../src/remarkFormulas.js'
import {liveMath,insertFormula,startEquation,exitEquation} from '../src/liveMath.js'

function editor(doc,anchor=0,head=anchor){
  const view={
    state:EditorState.create({doc,selection:{anchor,head},extensions:[markdownLanguage,liveMath,history()]}),
    dispatch:spec=>{view.state=spec.state??view.state.update(spec).state},
    text:()=>view.state.doc.toString(),
    spans:()=>view.state.field(liveMath).spans,
    focus(){}
  }
  return view
}

test('笔记中四种定界符、相邻公式、方括号参数和多行矩阵的源码位置一致',()=>{
  const values=['$a_1$','$b^2$','\\(\\sqrt[3]{x}\\)','$$\\left[0,1\\right]$$',
    '\\[\n\\begin{pmatrix}\n1&0\\\\[4pt]\n0&1\n\\end{pmatrix}\n\\]']
  const doc='🌱 '+values[0]+values[1]+' 和 '+values.slice(2).join('\n\n')+'\n\n## 结论'
  for(const spans of [mathSpans(doc),editor(doc).spans()]){
    assert.deepEqual(spans.map(s=>doc.slice(s.from,s.to)),values)
    assert.deepEqual(spans.map(s=>s.display),[false,false,false,true,true])
    for(const s of spans)assert.ok(formulaHTML(s.value,s.display)?.includes('class="katex"'))
  }
})

test('价格、转义、链接、图片、代码和残缺公式不会吞掉后面的段落',()=>{
  const raw=['$20，$8。$x$','\\$literal\\$','`$code$`','```tex\n$$\nA\n$$\n```',
    '[链接](https://example.org/$x$) ![图](./$y$.png)','    $code$',
    '$unfinished\n## 标题','$$\n不完整\n\n## 结论','$$q$$','\\[a\n\n正文 $b$'].join('\n\n')
  assert.deepEqual(editor(raw).spans().map(s=>s.value),['x','q','b'])
  assert.equal(formulaHTML('\\frac{oops}'),null)
  assert.equal(formulaHTML('\\unknownCommand{a}'),null)
  assert.doesNotMatch(formulaHTML('\\href{javascript:alert(1)}{x}')??'',/<a |href=/)
})

test('实时编辑中表格直接交给单元格渲染，预览保留外部文字格式和公式下标',()=>{
  const raw='| 表头 | 公式 |\n|---|---|\n| A | $x_1+y_2$ |\n\n**公式** $z$'
  assert.deepEqual(editor(raw).spans().map(n=>n.value),['z'])
  const reader=unified().use(parse).use(gfm).use(remarkFormulas)
  const tree=reader.parse(raw)
  assert.equal(tree.children[0].children[1].children[1].children[0].data.hProperties.value,'x_1+y_2')
  assert.equal(tree.children[1].children[0].type,'strong')
  assert.equal(tree.children[1].children[2].data.hProperties.value,'z')
  assert.ok(!JSON.stringify(tree).includes('\ue000'))
})

test('增强模式使用原生公式节点，并保留未闭合公式后的独立标题',()=>{
  const parser=unified().use(parse).use(math).use(remarkRichFormulas)
  const raw=['行内 \\(a+b\\)','$$x^2$$','后文','','\\[x=1\\]','','$$','尚未写完','','## 仍是标题'].join('\n')
  const tree=parser.parse(raw)
  assert.deepEqual(tree.children.map(node=>node.type),['paragraph','code','paragraph','code','paragraph','heading'])
  assert.equal(tree.children[0].children[1].type,'inlineMath')
  assert.equal(tree.children[1].lang,'LaTeX')
  assert.equal(tree.children[2].children[0].value,'后文')
  assert.equal(tree.children[3].value,'x=1')
  assert.equal(tree.children.at(-1).children[0].value,'仍是标题')
})

test('独立公式补全可以在正文前使用，光标位置、撤销、重做和退出保持一致',()=>{
  for(const [open,close] of [['$$','$$'],['\\[','\\]']]){
    const view=editor(open+'后文',2)
    assert.ok(startEquation(view))
    const raw=open+'\n\n'+close+'\n后文'
    assert.equal(view.text(),raw)
    assert.equal(view.state.selection.main.head,3)
    assert.ok(undo(view))
    assert.equal(view.text(),open+'后文')
    assert.ok(redo(view))
    assert.equal(view.text(),raw)
    view.dispatch({changes:{from:3,insert:'x+1'},selection:{anchor:6}})
    assert.equal(view.spans()[0].block,true)
    assert.ok(exitEquation(view))
    assert.equal(view.state.selection.main.head,view.text().indexOf('后文'))
    assert.equal(view.text(),open+'\nx+1\n'+close+'\n后文')
    view.dispatch({selection:{anchor:2}})
    assert.ok(!startEquation(view))
    view.dispatch({selection:{anchor:view.spans()[0].to}})
    assert.ok(!startEquation(view))
  }
})

test('选择正文插入行内或独立公式，保留选区且代码块内不触发补全',()=>{
  const view=editor('前x^2后',1,4)
  assert.ok(insertFormula(view,false))
  assert.equal(view.text(),'前$x^2$后')
  assert.equal(view.state.sliceDoc(view.state.selection.main.from,view.state.selection.main.to),'x^2')
  assert.ok(undo(view))
  assert.ok(insertFormula(view,true))
  assert.equal(view.text(),'前\n$$\nx^2\n$$\n后')
  const code=editor('```tex\n$$\n```',9)
  assert.ok(!insertFormula(code,true))
  assert.ok(!startEquation(code))
  const paired=editor('$$\n$$',2)
  assert.ok(startEquation(paired))
  assert.equal(paired.text(),'$$\n\n$$')
})

