import test from 'node:test'
import assert from 'node:assert/strict'
import {Schema} from '@milkdown/kit/prose/model'
import {EditorState,Plugin,TextSelection} from '@milkdown/kit/prose/state'
import {history,undo,redo} from '@milkdown/kit/prose/history'
import {unified} from 'unified'
import parse from 'remark-parse'
import gfm from 'remark-gfm'
import {cardMathTree,convertCardFormulas,preserveLiteralMath,startCardFormula} from '../src/cardMath.js'

const reader=unified().use(parse).use(gfm)
function formulas(raw) {
  const result=[]
  const visit=node=>{
    if(node.type==='cardFormula')result.push(node.value)
    node.children?.forEach(visit)
  }
  visit(cardMathTree(value=>reader.parse(value),raw))
  return result
}

const schema=new Schema({
  nodes:{
    doc:{content:'block+'},paragraph:{group:'block',content:'inline*'},
    code_block:{group:'block',content:'text*',code:true},
    text:{group:'inline'},card_formula:{group:'inline',inline:true,atom:true,attrs:{raw:{}}},
  },marks:{code:{code:true}}
})
function makeView(prefix='',block='paragraph'){
  const paragraph=schema.node(block,null,prefix?schema.text(prefix):null)
  const doc=schema.node('doc',null,paragraph)
  const view={
    state:EditorState.create({schema,doc,selection:TextSelection.create(doc,prefix.length+1),
      plugins:[history(),new Plugin({appendTransaction:convertCardFormulas})]}),
    editable:true,
    dispatch:tr=>{view.state=view.state.apply(tr)},
    nodeDOM:()=>({firstElementChild:{click:()=>{view.clicked=true}}}),
    type:value=>view.dispatch(view.state.tr.insertText(value)),
    raw:()=>view.state.doc.firstChild.content.content.map(n=>n.text??n.attrs.raw).join(''),
  }
  return view
}

test('卡片解析保留定界符、矩阵换行、下标、反斜线及行内格式',()=>{
  const first='$a_1+b_2$',second=String.raw`$$\frac{a}{b}$$`
  const matrix=String.raw`$$
\begin{matrix} 1 & 0 \\ 0 & 1 \end{matrix}
$$`
  const bracket=String.raw`\[\sqrt{c}\]`,paren=String.raw`\(\alpha\)`
  assert.deepEqual(formulas(['**'+first+'**，'+paren,second,bracket,matrix,'后文'].join('\n\n')),
    [first,paren,second,bracket,matrix])
  assert.deepEqual(formulas('| 公式 |\n|---|\n| '+first+' |'),[first])
})

test('普通金额、转义美元、代码块和链接地址都不当作卡片公式',()=>{
  const source=['原价 $5，现价 $3。','\\$literal\\$','`$code$`','```tex\n$x$\n```','[查看](https://a.com/$x$)'].join('\n\n')
  assert.deepEqual(formulas(source),[])
  assert.equal(preserveLiteralMath('$x$ 和 $y$'),'\\$x\\$ 和 \\$y\\$')
  assert.equal(preserveLiteralMath('原价 $5，现价 $3。'),'原价 $5，现价 $3。')
  assert.equal(preserveLiteralMath('$x'),'$x')
})

test('普通卡片输入或粘贴多条公式后保留周围内容，撤销和重做可还原',()=>{
  const v=makeView('开头')
  const raw=String.raw`概率 $p(x_i)$，$$\sum_i p_i=1$$，结尾`
  v.type(raw)
  assert.equal(v.raw(),'开头'+raw)
  assert.equal(v.state.doc.firstChild.childCount,5)
  assert.equal(v.state.doc.firstChild.child(1).attrs.raw,'$p(x_i)$')
  assert.equal(v.state.doc.firstChild.child(3).attrs.raw,'$$\\sum_i p_i=1$$')
  assert.ok(undo(v.state,v.dispatch))
  assert.equal(v.raw(),'开头')
  assert.ok(redo(v.state,v.dispatch))
  assert.equal(v.raw(),'开头'+raw)
})

test('逐字输入与代码隔离，公式切换为行内代码时不丢文字',()=>{
  const v=makeView()
  for(const c of '$x_1$')v.type(c)
  assert.equal(v.state.doc.firstChild.firstChild.attrs.raw,'$x_1$')
  v.dispatch(v.state.tr.addMark(1,2,schema.mark('code')))
  assert.equal(v.state.doc.textContent,'$x_1$')
  const code=makeView('','code_block')
  code.type('$x$')
  assert.equal(code.state.doc.textContent,'$x$')
  const pending=makeView('`')
  pending.type('$x$')
  assert.equal(pending.state.doc.textContent,'`$x$')
})

test('行首双美元按回车进入独立公式编辑，保留后文，代码块中不启动',()=>{
  const v=makeView('$$后文')
  v.dispatch(v.state.tr.setSelection(TextSelection.create(v.state.doc,3)))
  assert.ok(startCardFormula(v,{key:'Enter'}))
  assert.equal(v.clicked,true)
  assert.equal(v.raw(),'$$\n\n$$后文')
  assert.equal(startCardFormula(makeView('$$','code_block'),{key:'Enter'}),false)
  assert.equal(startCardFormula(makeView('金额 $$'),{key:'Enter'}),false)
})

