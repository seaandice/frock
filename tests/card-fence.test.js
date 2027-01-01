import test from 'node:test'
import assert from 'node:assert/strict'
import {cardFenceEdit} from '../src/cardFence.js'
import {blocks} from '../src/mogeText.js'

const apply=(text,pos,key,paste)=>{
  const change=cardFenceEdit(text,pos,key,paste)
  if(!change)return
  return text.slice(0,change.from??pos)+change.insert+text.slice(change.to??pos)
}
test('卡片新建代码块只影响新行，保留后续正文与原代码块',()=>{
  const rest='后文\n\n```python\nprint(1)\n```'
  const next=apply('``'+rest,2,'`')
  assert.equal(next,'```\n```\n'+rest)
  assert.deepEqual(blocks(next).map(b=>b.type),['code','paragraph','code'])
  assert.equal(apply(rest,0,null,'```py\nprint(2)'), '```py\nprint(2)\n```\n'+rest)
  assert.equal(apply(rest,0,null,'```py\nprint(2)\n```'),undefined)
  assert.equal(apply('示例 ``',5,'`'),undefined)
})
test('卡片手动闭合不重复插入结束标记，嵌套代码不被更改',()=>{
  const first='```\nprint(1)\n``'
  assert.equal(apply(first+'\n```\n后文',first.length,'`'),first+'`\n后文')
  assert.equal(apply('````\n``\n````',7,'`'),undefined)
  assert.equal(apply(first+'\n后文',first.length,'`'),undefined)
})
