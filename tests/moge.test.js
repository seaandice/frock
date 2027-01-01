import test from 'node:test'
import assert from 'node:assert/strict'
import {blocks,serialize,childLink,formatText} from '../src/mogeText.js'

test('墨格表格标识、转义竖线与对齐可往返',()=>{
  const id='1'.repeat(32)
  const text='<!-- moge:table='+id+' -->\n\n| A | B |\n|:---|---:|\n| **a**\\|b | $x_i$ |\n'
  const [b]=blocks(text)
  assert.equal(b.id,'table-'+id)
  assert.deepEqual(b.rows[1],['**a**|b','$x_i$'])
  const [copy]=blocks(serialize(b.rows,b.align))
  assert.deepEqual(copy.rows,b.rows)
  assert.deepEqual(copy.align,['left','right'])
  const link='[子文档](笔记.cells/table-'+id+'/%E6%B5%8B%E8%AF%95.md)'
  assert.equal(childLink(link,'学习/笔记.md').path,'学习/笔记.cells/table-'+id+'/测试.md')
  assert.equal(childLink('[外部](https://example.com)','学习/笔记.md'),undefined)
})
test('正文块位置与代码围栏',()=>{
  const raw='## 标题\n\n正文\n\n~~~md\n|a|b|\n|---|---|\n~~~'
  const list=blocks(raw)
  assert.deepEqual(list.map(b=>b.type),['heading','paragraph','code'])
  for(const b of list)assert.equal(raw.slice(b.start,b.end),b.raw)
  assert.equal(formatText('bold','内容').value,'**内容**')
})

import {fencedCode} from '../src/mogeText.js'
test('替换代码保留语言与围栏，正文保持独立',()=>{
  for(const marker of ['```','~~~~']){
    const raw=marker+'python\nprint(1)\n'+marker
    const code=fencedCode(raw)
    assert.equal(code.body,'print(1)')
    assert.equal(code.encode(code.body),raw)
    for(const value of ['', 'print(2)',marker+'\nprint(3)','a\n\n']){
      const output=code.encode(value)
      assert.equal(fencedCode(output).body,value)
      assert.deepEqual(blocks(output+'\n\n正文').map(b=>b.type),['code','paragraph'])
    }
  }
})
