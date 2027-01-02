import test from 'node:test'
import assert from 'node:assert/strict'
import {EditorState,Transaction} from '@codemirror/state'
import {syntaxTree} from '@codemirror/language'
import {markdownLanguage} from '@codemirror/lang-markdown'
import {deleteCharBackward,deleteCharForward,history,redo,undo} from '@codemirror/commands'
import {fenceAt,fenceCompletion,enter,liveFenceBoundary,closeOpenFence,afterFence,selectLiveRegion} from '../src/liveCommands.js'

function editor(doc,pos=0,{enabled=true,readOnly=false,source=false}={}){
  let state=EditorState.create({doc,selection:{anchor:pos},
    extensions:[markdownLanguage,history(),source?[]:liveFenceBoundary,enabled?fenceCompletion:[],EditorState.readOnly.of(readOnly)]})
  const view={get state(){return state},get text(){return state.doc.toString()},
    get pos(){return state.selection.main.head},focus(){},
    dispatch(tr){state=tr.state||state.update(tr).state},
    write(value,userEvent='input.type'){state=state.update(state.replaceSelection(value),{userEvent}).state},
    type(value){for(const c of value)view.write(c)},
    paste(value){view.write(value,'input.paste')},
    enter(){enter(view,{autoFence:enabled,autoList:true})}}
  return view
}

test('实时编辑中全选只覆盖当前代码正文，重复全选、粘贴、删除和撤销均保留围栏与相邻内容',()=>{
  for(const [start,code,end] of [
    ['```python','    print("好")\n\nprint(2)','```'],
    ['~~~mermaid','flowchart LR\n    A[输入] --> B[输出]\n','~~~~'],
    ['````markdown','```js\nx\n```','````'],
    ['> ```js','> a\n> b','> ```'],
  ]){
    const prefix='前文\n\n'+start+'\n',suffix='\n'+end+'\n\n下文\n\n```js\ny\n```'
    const doc=prefix+code+suffix,pad=start.startsWith('>')?'> ':''
    for(const at of [prefix.length-2,prefix.length,prefix.length+code.length,prefix.length+code.length+2]){
      const v=editor(doc,at)
      assert.ok(selectLiveRegion(v,false))
      assert.ok(selectLiveRegion(v,false))
      assert.equal(v.state.selection.main.from,prefix.length+pad.length)
      assert.equal(v.state.selection.main.to,prefix.length+code.length)
      v.paste('替换')
      assert.equal(v.text,prefix+pad+'替换'+suffix)
      assert.ok(undo(v))
      assert.equal(v.text,doc)
      assert.ok(selectLiveRegion(v,false))
      assert.ok(deleteCharBackward(v))
      assert.equal(v.text,prefix+pad+suffix)
    }
  }
})

test('空代码框不误选文档，正文、跨区选择和源码模式保留整篇全选',()=>{
  const doc='正文\n\n```js\n\n```\n\n结束',at=doc.indexOf('js')+3
  const empty=editor(doc,at)
  assert.ok(selectLiveRegion(empty,false))
  assert.ok(empty.state.selection.main.empty)
  empty.type('x')
  assert.equal(empty.text,doc.slice(0,at)+'x'+doc.slice(at))
  for(const [anchor,head,source] of [[0,0,false],[1,at,false],[at,at,true]]){
    const v=editor(doc,anchor,{source})
    v.dispatch({selection:{anchor,head}})
    assert.ok(selectLiveRegion(v,source))
    assert.equal(v.state.selection.main.from,0)
    assert.equal(v.state.selection.main.to,doc.length)
  }
})

test('在旧代码块前逐字键入三个反引号，回车前后标题和后文均保持独立',()=>{
  for(const old of ['```js\nx\n```','```\nx\n```','```canvas\n图.canvas\n```','| A |\n|---|\n| B |']){
    const before='开头\n\n',after='\n# 原标题\n\n正文\n\n'+old+'\n\n尾段'
    const v=editor(before+after,before.length)
    v.type('```')
    assert.equal(v.text,before+'```\n```'+after)
    assert.equal(v.pos,before.length+3)
    assert.match(syntaxTree(v.state).toString(),/ATXHeading1/)
    assert.equal(fenceAt(v.state,v.text.indexOf('正文')),null)
    v.type('python')
    v.enter()
    v.type('print(42)')
    assert.equal(v.text,before+'```python\nprint(42)\n```'+after)
    assert.equal(fenceAt(v.state,v.text.indexOf('尾段')),null)
  }
})

test('在已有行开头建代码块，撤销、重做或退格都不会在原文前遗留结束标记',()=>{
  const v=editor('原有正文\n\n尾段')
  v.type('```')
  assert.equal(v.text,'```\n```\n原有正文\n\n尾段')
  assert.ok(deleteCharBackward(v))
  assert.equal(v.text,'``原有正文\n\n尾段')
  v.type('``py')
  assert.equal(v.text,'````py\n````\n原有正文\n\n尾段')
  const pasted=editor('原有正文')
  pasted.paste('```js\nx')
  assert.equal(pasted.text,'```js\nx\n```\n原有正文')
  assert.ok(undo(pasted))
  assert.equal(pasted.text,'原有正文')
  assert.ok(redo(pasted))
  assert.equal(pasted.text,'```js\nx\n```\n原有正文')
})

test('手动输入结尾时越过已有结束行，不把第二个结束标记解析成新代码块',()=>{
  for(const mark of ['```','~~~~','````']){
    const v=editor('\n# 后文')
    v.type(mark+'python')
    v.enter()
    v.type('print(1)')
    v.enter()
    v.type(mark)
    assert.equal(v.text,mark+'python\nprint(1)\n'+mark+'\n# 后文')
    assert.equal(v.pos,v.text.indexOf('\n#'))
    assert.equal(fenceAt(v.state,v.text.indexOf('后文')),null)
  }
})

test('粘贴完整或残缺的代码时只处理片段本身，未闭合的内容不到原文中寻找结束标记',()=>{
  const split=editor('前文后文',2)
  split.paste('```js\nx\n```')
  assert.equal(split.text,'前文\n```js\nx\n```\n后文')
  assert.equal(split.pos,split.text.indexOf('\n后文'))
  const rest='正文\n\n```ts\nlet n = 0\n```'
  for(const [value,result] of [
    ['```js','```js\n```'],
    ['```js\n','```js\n\n```'],
    ['~~~js\nx','~~~js\nx\n~~~'],
    ['```js\nx\n```','```js\nx\n```'],
    ['前文\n\n```py\nx','前文\n\n```py\nx\n```'],
    ['````md\n```\nx\n```','````md\n```\nx\n```\n````']
  ]){
    const v=editor(rest)
    v.paste(value)
    assert.equal(v.text,result+'\n'+rest)
    assert.equal(fenceAt(v.state,v.text.indexOf('正文')),null)
  }
})

test('原有代码、行内示例、中文输入、外部同步、只读状态和关闭自动补全',()=>{
  const text='```py\nvalue\n```\n\n尾段'
  const original=editor(text,5)
  original.type('thon')
  assert.equal(original.text,'```python\nvalue\n```\n\n尾段')
  const example=editor('````md\n\n````',7)
  example.type('```')
  assert.equal(example.text,'````md\n```\n````')
  const inline=editor('示例 ',3)
  inline.type('```')
  assert.equal(inline.text,'示例 ```')
  for(const chars of ['···','｀｀｀']){
    const v=editor('\n尾段')
    v.write(chars+'python','input.type.compose')
    v.enter()
    assert.equal(v.text,'```python\n\n```\n尾段')
  }
  const external=editor('')
  external.dispatch({changes:{from:0,insert:'```\n正文'},annotations:Transaction.remote.of(true)})
  assert.equal(external.text,'```\n正文')
  for(const options of [{enabled:false},{readOnly:true}]){
    const v=editor('\n尾段',0,options)
    v.type('```')
    assert.equal(v.text,'```\n尾段')
  }
})


test('第 10 行紧挨上一段，输入反引号后停顿和输入语言都不会改变下方的表格、标题和段落',()=>{
  const left='标题\n\n正文\n\n\n\n\n\n上段\n',tail='\n\n下一段\n\n|A|B|\n|---|---|\n|1|2|\n\n## More\n'+'内容\n'.repeat(68)
  const v=editor(left+tail,left.length)
  v.type('```')
  assert.equal(v.text,left+'```\n```'+tail)
  v.type('python')
  assert.match(syntaxTree(v.state).toString(),/Table\(/)
  v.enter()
  v.type('print(42)')
  assert.equal(v.text,left+'```python\nprint(42)\n```'+tail)
  assert.equal(fenceAt(v.state,v.text.indexOf('下一段')),null)
})

test('多一个空行、粘贴末尾换行和结束符后立即打字，后文仍然在代码区外',()=>{
  const before='```py\nx\n',tail='\n## 保留标题\n\n后文'
  for(const extra of ['','\n','\n\n']){
    const v=editor(before+extra+'\n```'+tail,before.length)
    v.type('```')
    assert.equal(v.text,before+'```'+extra+tail)
    v.type('下一段')
    assert.equal(v.text,before+'```\n下一段'+extra+tail)
    assert.equal(fenceAt(v.state,v.text.indexOf('后文')),null)
  }
  const p=editor('```py\nx\n```'+tail,before.length-1)
  p.paste('\n```\n')
  assert.equal(p.text,before+'```\n'+tail)
  assert.equal(fenceAt(p.state,p.text.indexOf('后文')),null)
})

test('实时编辑防止退格、Delete 误合并结束行和下段，显式选区和源码编辑不受限制',()=>{
  const block='```js\nx\n```',text=block+'\n后续文字'
  for(const [pos,cmd] of [[block.length+1,deleteCharBackward],[block.length,deleteCharForward],[block.length,deleteCharBackward]]){
    const v=editor(text,pos)
    cmd(v)
    assert.equal(v.text,text)
  }
  const source=editor(text,block.length+1,{source:true})
  deleteCharBackward(source)
  assert.equal(source.text,block+'后续文字')
  const v=editor(text)
  v.dispatch({selection:{anchor:0,head:block.length+1}})
  deleteCharForward(v)
  assert.equal(v.text,'后续文字')
  assert.ok(undo(v))
  assert.equal(v.text,text)
})

test('列表、序号、引用和深层缩进在对应层级闭合，行内三反引号仍是普通输入',()=>{
  for(const [prefix,indent] of [['- ','  '],['1. ','   '],['> ','> '],['> - ','>   '],['- 测试\n    ','    ']]){
    const tail='\n'+indent+'原有正文\n\n## 标题'
    const v=editor(prefix+tail,prefix.length)
    v.type('```python')
    assert.equal(v.text,prefix+'```python\n'+indent+'```'+tail)
    v.enter()
    v.type('42')
    assert.equal(v.text,prefix+'```python\n'+indent+'42\n'+indent+'```'+tail)
    assert.equal(fenceAt(v.state,v.text.indexOf('原有正文')),null)
  }
  const prose=editor('示例 ',3)
  prose.type('```')
  assert.equal(prose.text,'示例 ```')
})

test('未闭合的历史文件只在用户选择结束位置后修改，撤销恢复原始文件',()=>{
  const text='```py\nx\n## 标题\n原文',v=editor(text)
  assert.equal(v.text,text)
  assert.ok(closeOpenFence(v,0,7))
  assert.equal(v.text,'```py\nx\n```\n## 标题\n原文')
  assert.equal(closeOpenFence(v,0,7),false)
  assert.ok(undo(v))
  assert.equal(v.text,text)
  assert.equal(closeOpenFence(editor(text,0,{readOnly:true}),0,5),false)
})


test('结束行开头重打反引号、分隔处删字或结束标记中按回车都不会吞掉后文',()=>{
  const first='```py\nx\n',tail='```\n## 保留\n正文',text=first+tail
  for(const [pos,cmd] of [[first.length,deleteCharForward],[first.length,deleteCharBackward],[first.length-1,deleteCharForward]]){
    const v=editor(text,pos)
    cmd(v)
    assert.equal(v.text,text)
  }
  const v=editor(text,first.length)
  v.type('```')
  assert.equal(v.text,text)
  assert.equal(v.pos,first.length+3)
  const w=editor(text,first.length+1)
  w.enter()
  assert.equal(w.text,first+'```\n\n## 保留\n正文')
  const t=editor(text,first.length)
  t.type('y')
  assert.equal(t.text,first+'y\n'+tail)
})

test('在未结束的旧代码中按离开快捷键，只在当前行结束，保留后文并可撤销',()=>{
  const text='```py\nx\n## 标题\n正文',v=editor(text,7)
  assert.ok(afterFence(v))
  v.type('新文字')
  assert.equal(v.text,'```py\nx\n```\n新文字\n## 标题\n正文')
  assert.equal(fenceAt(v.state,v.text.indexOf('正文')),null)
  assert.ok(undo(v))
  assert.ok(undo(v))
  assert.equal(v.text,text)
})
