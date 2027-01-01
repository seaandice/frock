import test from 'node:test'
import assert from 'node:assert/strict'
import {formatRange,lineBreak,countWords,inputText,sourceOffset} from '../src/writing.js'
import {blocks,proseSpans} from '../src/mogeText.js'

const modify=(text,a,b,action)=>{
  const {from,to,insert,anchor,head}=formatRange(text,a,b,action)
  const next=text.slice(0,from)+insert+text.slice(to)
  return [next,anchor,next.slice(anchor,head)]
}

test('标题级别替换、切回正文和多行选择保留边界',()=>{
  assert.deepEqual(modify('开头\n## 段落\n末尾',7,7,'h3'),['开头\n### 段落\n末尾',8,''])
  assert.deepEqual(modify('### 段落',5,5,'h0'),['段落',1,''])
  assert.deepEqual(modify('甲\n乙\n丙',0,4,'number'),['1. 甲\n2. 乙\n丙',0,'1. 甲\n2. 乙'])
  assert.deepEqual(modify('',0,0,'h1'),['# ',2,''])
})

test('行内格式保留选区，重复触发还原原文',()=>{
  for(const [key,tag] of [['bold','**'],['italic','*'],['code','`'],['highlight','=='],['strike','~~']]){
    const value='a'+tag+'内容'+tag+'b',at=1+tag.length
    assert.deepEqual(modify('a内容b',1,3,key),[value,at,'内容'])
    assert.deepEqual(modify(value,at,at+2,key),['a内容b',1,'内容'])
    assert.deepEqual(modify(value,1,value.length-1,key),['a内容b',1,'内容'])
  }
  assert.deepEqual(modify('网站',0,2,'link'),['[网站](https://example.com)',5,'https://example.com'])
  assert.deepEqual(modify('',0,0,'highlight'),['==高亮文字==',2,'高亮文字'])
})

test('回车续写任务、有序列表、引用，空项目退出，Shift 换行',()=>{
  assert.equal(lineBreak('- [X] 写完').insert,'\n- [ ] ')
  assert.equal(lineBreak('段落\n  9) 测试').insert,'\n  10) ')
  assert.equal(lineBreak('> > 说明').insert,'\n> > ')
  assert.deepEqual(lineBreak('- [ ] '),{remove:6,insert:'\n'})
  assert.deepEqual(lineBreak('> '),{remove:2,insert:'\n'})
  assert.equal(lineBreak('- 继续',true).insert,'  \n')
  assert.equal(lineBreak('正文').insert,'\n\n')
})

test('标记位置与原始字符一致，行内代码不重复高亮',()=>{
  const text='🌊 **中文** 和 ==重点==、`==原样==`，$x_i$、[笔记](doc.md)'
  const parts=proseSpans(text).map(s=>[s.kind,text.slice(s.a,s.b),text.slice(s.from,s.to)])
  assert.deepEqual(parts,[
    ['bold','中文','**中文**'],['highlight','重点','==重点=='],['inline','==原样==','`==原样==`'],
    ['math','x_i','$x_i$'],['link','笔记','[笔记](doc.md)'],
  ])
})

test('复选框只修改任务标记，跳过正文与代码中的方括号',()=>{
  const text='开头 [ ]\n\n- [x] 甲\n  - [ ] 子任务\n- [X] `[ ]`'
  const offsets=blocks(text).flatMap(b=>b.tasks??[])
  assert.deepEqual(offsets.map(p=>text[p]),['x',' ','X'])
  assert.deepEqual(offsets.map(p=>text.slice(p-1,p+2)),['[x]','[ ]','[X]'])
})

test('表格上方插入段落后保留隐藏标识',()=>{
  const id='a'.repeat(32)
  const original='介绍\n\n<!-- moge:table='+id+' -->\n\n| 参数 | 值 |\n|---|---|\n|a|b|'
  const table=blocks(original)[1]
  const pos=table.markerStart
  const next=original.slice(0,pos)+'新增内容\n\n'+original.slice(pos)
  assert.deepEqual(blocks(next).map(b=>b.type),['paragraph','paragraph','table'])
  assert.equal(blocks(next)[2].id,'table-'+id)
})

test('跨平台换行符与编辑器的光标位置可以往返',()=>{
  const raw='🌊\r\n含有\r\n段落\n结束'
  const value=inputText(raw)
  assert.equal(value,'🌊\n含有\n段落\n结束')
  for(let i=0;i<=value.length;i++){
    assert.equal(inputText(raw.slice(0,sourceOffset(raw,i))),value.slice(0,i))
  }
})

test('字词统计忽略链接地址、注释与代码语言标签',()=>{
  assert.equal(countWords('中文 [GitHub](https://example.com) 42 <!-- moge:table=1 -->\n```python\nprint()\n```'),5)
})
