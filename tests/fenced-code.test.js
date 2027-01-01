import test from 'node:test'
import assert from 'node:assert/strict'
import {blocks,fencedCode,fenceShortcut,fenceSuffix,codeInsertion} from '../src/mogeText.js'

test('新建代码块支持中文键盘和语言，不把普通行内文本识别成代码块',()=>{
  for(const line of ['```python','···python','｀｀｀python','~~~python','  ```python']){
    const fence=fenceShortcut(line)
    assert.equal(fence.info,'python')
    const inserted=codeInsertion('开头',fence.encode(''),'末尾')
    assert.equal(inserted.key,'code1')
    assert.equal(inserted.code.body,'')
    assert.deepEqual(blocks(inserted.original).map(b=>b.type),['paragraph','code','paragraph'])
  }
  for(const line of ['`inline`','说明···','···一段话','```a`','    ~~~','a\n~~~'])assert.ok(!fenceShortcut(line))
})
test('完整、未闭合、嵌套的代码，保留后续正文、表格和相邻代码块',()=>{
  const next='| A | B |\n|---|---|\n| a | b |\n\n~~~js\n1\n~~~'
  for(const left of ['```py\na','~~~c\nb\n','```\n```','````md\n```\n````']){
    const raw=fencedCode('```').encode('```\n正文\n```\n\n')
    const added=codeInsertion(left,raw,next)
    const parts=blocks(added.original)
    assert.deepEqual(parts.map(b=>b.type),['code','code','table','code'])
    assert.equal(added.original.slice(added.start,added.end),raw)
    assert.equal(added.original.slice(parts[2].start),next)
    assert.equal(fenceSuffix(added.original),'')
    assert.equal(parts[0].fence.closed,true)
  }
})
test('粘贴时只补未闭合的顶层围栏，已有内容保持原样',()=>{
  assert.equal(fenceSuffix('普通文字 ```'),'')
  assert.equal(fenceSuffix('~~~py\r\nx'),'\r\n~~~')
  assert.equal(fenceSuffix('```md\n~~~js\n```'),'')
  assert.equal(fenceSuffix('```js\n1\n```\n\n~~~~\n'),'~~~~')
})
test('保留空行、CRLF、语言、长行和结尾围栏宽度',()=>{
  const body='\n'+ '字'.repeat(5000)+'\n\n'
  const raw='~~~py\r\n'+body.replaceAll('\n','\r\n')+'\r\n~~~~ '
  const fence=blocks(raw)[0].fence
  assert.equal(fence.body,body)
  assert.equal(fence.encode(body),raw)
  assert.equal(fence.encode(body,'cpp'),raw.replace('py','cpp'))
  assert.equal(fencedCode(fence.encode('    1\n~~~~~\n')).body,'    1\n~~~~~\n')
})
