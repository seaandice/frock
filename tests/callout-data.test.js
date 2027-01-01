import test from 'node:test'
import assert from 'node:assert/strict'
import {EditorState} from '@codemirror/state'
import {CALL_OUT_MARKER,readCallouts,writeCallouts,mapCallouts,overlapsCallout} from '../src/calloutData.js'

function span(body,quote){
  const from=body.indexOf(quote)
  assert.ok(from>=0)
  return {from,to:from+quote.length}
}
const note=(body,quote,extra={})=>({
  id:'a-1',kind:'wave',stroke:'#ba3322',fill:'#ffD7B5',align:'right',text:'解释',...span(body,quote),...extra
})
function mapped(doc,items,changes){
  const tr=EditorState.create({doc}).update({changes})
  return mapCallouts(items,tr.changes,tr.newDoc,tr.startState.doc)
}

test('批注只在文件尾写一条注释，正文、换行、表情和用户输入的 HTML 安全往返',()=>{
  for(const raw of ['# 原文\r\n\r\n🙂需要标注的内容\r\n','\n🙂需要标注的内容  ','🙂需要标注的内容\r\n一\n二\r\n\n','🙂需要标注\n混合换行\r']){
    const body=raw.replace(/\r\n?/g,'\n')
    const item=note(body,'🙂需要标注',{text:'B < A && C -->\n<script>alert("x")</script><!-- -- ---'})
    const annotated=writeCallouts(body,[item],raw)
    assert.ok(annotated.startsWith(raw))
    assert.ok(annotated.includes('需要标注'))
    const footer=annotated.split(CALL_OUT_MARKER)[1].split(' -->')[0]
    assert.doesNotMatch(footer,/--|[<>]/)
    assert.deepEqual(readCallouts(annotated),{body,items:[item]})
    assert.equal(writeCallouts(body,[item],annotated),annotated)
    assert.equal(writeCallouts(body,[],annotated),raw)
  }
})

test('仅识别格式正确的文件末尾批注，拒绝越界数据、非法颜色、重复标识、截断或后续正文',()=>{
  const body='不动原文',item=note(body,'原文')
  const raw=writeCallouts(body,[item])
  for(const sample of [
    raw.replace('callouts:v1','callouts:v2'),raw.replace('#ba3322','url(x)'),raw.replace('"from":2','"from":-2'),
    raw.replace('"kind":"wave"','"kind":"script"'),raw.slice(0,-7),raw+'不是注释',
    writeCallouts(body,[item,item]),body+'\n\n'+CALL_OUT_MARKER+'{bad json} -->',
  ]){
    assert.deepEqual(readCallouts(sample),{body:sample,items:[]})
  }
  assert.deepEqual(readCallouts(raw.trimEnd()),{body,items:[item]})
})

test('原文与目标文字各自独立跟踪，在选区边缘插字、跨段修改与数学符号保持对应',()=>{
  const body='由 ABC 得到\n\n结果 XYZ 。'
  const item=note(body,'ABC',{kind:'box',target:span(body,'XYZ'),text:'',align:'left'})
  const changes=[{from:0,insert:'标题\n'},{from:item.from,insert:'('},{from:item.from+1,insert:'＋'},
    {from:item.to,insert:')'},{from:item.target.from,to:item.target.to,insert:'X∧Y'}]
  const result='标题\n由 (A＋BC) 得到\n\n结果 X∧Y 。'
  const items=mapped(body,[item],changes)
  assert.deepEqual(items,[note(result,'A＋BC',{kind:'box',target:span(result,'X∧Y'),text:'',align:'left'})])
  assert.deepEqual(readCallouts(writeCallouts(result,items)),{body:result,items})
  assert.deepEqual(mapped(result,items,{...items[0].target,insert:''}),[])
  assert.deepEqual(mapped(result,items,{from:0,to:result.length,insert:''}),[])
})

test('替换整行格式只在被替换的区域重找锚点，删除范围不误贴到相同文本',()=>{
  const body='前 黄色 后\n另一处 黄色'
  const item=note(body,'黄色')
  const end=body.indexOf('\n')
  const changed='## 前 黄色 后'
  assert.deepEqual(mapped(body,[item],{from:0,to:end,insert:changed}),[note(changed,'黄色')])
  assert.deepEqual(mapped(body,[item],{from:0,to:end,insert:'新标题'}),[])
  assert.deepEqual(mapped(body,[item],{from:item.from,to:item.to,insert:''}),[])
})

test('冲突包括两端，不阻止紧邻、编辑本条或标记其他段落',()=>{
  const body='甲乙 丙丁 戊己'
  const item=note(body,'甲乙',{target:span(body,'戊己')})
  assert.equal(overlapsCallout([item],span(body,'乙')),true)
  assert.equal(overlapsCallout([item],span(body,'戊')),true)
  assert.equal(overlapsCallout([item],span(body,' 丙丁 ')),false)
  assert.equal(overlapsCallout([item],span(body,'甲乙'),item.id),false)
  assert.equal(overlapsCallout([{...item,orphan:true}],span(body,'乙')),false)
})

test('外部编辑可通过上下文找回重复段落，锚点丢失或有歧义时保留为未定位批注',()=>{
  const body='输入 0 已连接。\n输出 0 待连接。'
  const item=note(body,'0',{target:span(body,'待连接')})
  const raw=writeCallouts(body,[item]),prefix='补充说明\n'
  const shifted=readCallouts(prefix+raw)
  assert.deepEqual(shifted.items,[note(prefix+body,'0',{target:span(prefix+body,'待连接')})])
  for(const changed of [body+'\n'+raw,raw.replace('待连接','已修改'),raw.replace('输入 0 已连接。\n','')]){
    const {body:next,items}=readCallouts(changed)
    assert.equal(items[0].orphan,true)
    assert.equal(items[0].text,item.text)
    assert.equal(items[0].quote,'0')
    assert.equal(items[0].target.quote,'待连接')
    assert.deepEqual(readCallouts(writeCallouts(next,items)),{body:next,items})
  }
})
