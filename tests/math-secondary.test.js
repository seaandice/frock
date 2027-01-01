import test from 'node:test'
import assert from 'node:assert/strict'
import {Schema} from '@milkdown/kit/prose/model'
import {EditorState,TextSelection} from '@milkdown/kit/prose/state'
import {history,undo,redo} from '@milkdown/kit/prose/history'
import {blocks,classicMathBreak,proseSpans} from '../src/mogeText.js'
import {pastedMath,pasteFormula} from '../src/mathPaste.js'

test('经典模式在公式两侧保留正文、标题和表格单元格的原始 UTF-16 位置',()=>{
  for(const formula of ['$$x+y$$','$$\r\n\\frac{1}{2}\r\n$$','\\[x_i^2\\]','\\[\n- x + y\n\\]']){
    const raw=['🌊 标题',formula,'后文','## 小节 $a_i$','','| 参数 | 值 |','|---|---|','| $x_i$ | 1 |'].join('\r\n')
    const list=blocks(raw)
    assert.deepEqual(list.map(n=>n.type),['paragraph','math','paragraph','heading','table'])
    assert.equal(list[1].raw,formula)
    assert.equal(list[3].title,'小节 a_i')
    assert.deepEqual(list[4].rows[1],['$x_i$','1'])
    for(const b of list)assert.equal(raw.slice(b.start,b.end),b.raw)
  }
})

test('经典段落中的公式不能干扰图片、强调、行内代码或美元金额',()=>{
  const text='🌊 ![图](a.png) $a*2*b_{i}==1$ **正文** \\(\\sqrt{x}\\) ![图](b.png) `$x$` \\$a\\$ $5 与 $10'
  const spans=proseSpans(text)
  assert.deepEqual(spans.map(s=>s.kind),['image','math','bold','math','image','inline'])
  assert.deepEqual(spans.filter(s=>s.kind==='image').map(s=>s.src),['a.png','b.png'])
  for(const s of spans.filter(s=>s.kind==='math')){
    assert.equal(text.slice(s.a,s.b),s.value)
    assert.equal(text.slice(s.from,s.to),s.open+s.value+s.close)
  }
  assert.deepEqual(proseSpans('\\(x\\)').map(s=>s.value),['x'])
  assert.equal(proseSpans('$$a+b$$')[0].display,true)
})

test('未闭合的公式保持普通文本，后续标题、表格和代码不受影响',()=>{
  for(const incomplete of ['$$\nx','\\[\nx']){
    const raw=incomplete+'\n# 正文\n\n| a |\n|---|\n| b |\n\n```tex\n$$x$$\n```'
    assert.deepEqual(blocks(raw).map(n=>n.type),['paragraph','heading','table','code'])
    assert.equal(proseSpans(raw).some(s=>s.kind==='math'),false)
  }
})

test('经典模式回车补全公式结束行，保留光标右侧的文本',()=>{
  for(const [open,close] of [['$$','$$'],['\\[','\\]']]){
    const value=open+'后文'
    const edit=classicMathBreak(value,open.length)
    assert.equal(value.slice(0,edit.from)+edit.insert+value.slice(edit.to),open+'\n\n'+close+'\n后文')
    assert.equal(edit.anchor,open.length+1)
    const complete=open+'\nx+y\n'+close
    assert.equal(classicMathBreak(complete,open.length+2).insert,'\n')
    assert.equal(classicMathBreak(complete,complete.length),undefined)
  }
})

const schema=new Schema({nodes:{
  doc:{content:'block+'},text:{group:'inline'},paragraph:{group:'block',content:'inline*'},
  code_block:{group:'block',content:'text*',code:true,attrs:{language:{default:''}}},
  math_inline:{group:'inline',inline:true,atom:true,attrs:{value:{}}},
  image:{group:'inline',inline:true,attrs:{src:{}}}
},marks:{strong:{},code:{code:true}}})
const paragraph=(...nodes)=>schema.node('paragraph',null,nodes)
function makeView(doc,from,to=from){
  return {state:EditorState.create({doc,plugins:[history()],selection:TextSelection.create(doc,from,to)}),
    dispatch(tr){this.state=this.state.apply(tr)}}
}
const paste=(view,value)=>pasteFormula(view,{clipboardData:{getData:()=>value}})

test('增强编辑粘贴独立公式不退化为行内，保留原文、样式、图片且能撤销重做',()=>{
  const prefix=schema.text('甲',[schema.mark('strong')])
  const suffix=schema.node('image',{src:'image.png'})
  const next=paragraph(schema.text('下一段'))
  const doc=schema.node('doc',null,[paragraph(prefix,schema.text('替换'),suffix),next])
  for(const value of ['$$\\sqrt{x}$$','$$\n\\sqrt{x}\n$$','\\[\\sqrt{x}\\]']){
    const view=makeView(doc,2,4)
    assert.equal(paste(view,value),true)
    const result=view.state.doc
    assert.equal(result.childCount,4)
    assert.ok(result.firstChild.eq(paragraph(prefix)))
    assert.equal(result.child(1).type.name,'code_block')
    assert.equal(result.child(1).attrs.language,'LaTeX')
    assert.equal(result.child(1).textContent,'\\sqrt{x}')
    assert.ok(result.child(2).eq(paragraph(suffix)))
    assert.ok(result.lastChild.eq(next))
    assert.ok(undo(view.state,tr=>view.dispatch(tr)))
    assert.ok(view.state.doc.eq(doc))
    assert.ok(redo(view.state,tr=>view.dispatch(tr)))
    assert.ok(view.state.doc.eq(result))
  }
})

test('增强编辑粘贴行内公式、普通文本、价格和代码分别处理',()=>{
  const doc=schema.node('doc',null,[paragraph()])
  for(const input of ['$x_i$','\\(x_i\\)']){
    const view=makeView(doc,1)
    assert.equal(paste(view,input),true)
    const expr=view.state.doc.firstChild.firstChild
    assert.equal(expr.type.name,'math_inline')
    assert.equal(expr.attrs.value,'x_i')
  }
  for(const input of ['正文 $x$','$$\n未结束','$5 和 $10','`$x$`','\\$x\\$'])assert.equal(pastedMath(input),undefined)
  const code=schema.node('doc',null,[schema.node('code_block')])
  assert.equal(paste(makeView(code,1),'$$x$$'),false)
  assert.equal(paste(makeView(schema.node('doc',null,[paragraph(schema.text('abc',[schema.mark('code')]))]),2),'$x$'),false)
})
