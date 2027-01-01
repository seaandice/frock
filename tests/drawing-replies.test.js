import test from 'node:test'
import assert from 'node:assert/strict'
import {readDrawingReply} from '../src/ai/readDrawingReply.js'
import {buildDrawing} from '../src/ai/diagramPlan.js'
import {makeLogicDoc} from '../src/logicModel.js'

const doc=makeLogicDoc('blank','circuit')
const node={id:'x',kind:'input',text:'输入 "A" } { \\ 和 ```'}
const plan={summary:'例子 {X}',nodes:[node],edges:[]}
const json=JSON.stringify(plan)
const block=(lang,body)=>'```'+lang+'\r\n'+body+'\r\n```'
const source='flowchart LR\nA[输入 A] -->|A| B[输出 B]'

test('可读取说明文字、思考前缀或单个围栏中的图，原样保留字符串里的引号和括号',()=>{
  for(const text of [
    json,'这是结果：\n'+json+'\n请核对。',block('JSON',json),block('',json),
    '已完成。\n'+block('json',json)+'\n希望有帮助！',
    '<think>先考虑格式 {"example":1}。</think>\n'+json,
    '<THINK>先核对引脚。</THINK>\nHere is the circuit:\n'+block(' json',json)
  ])assert.deepEqual(readDrawingReply(text,'circuit'),plan)
})

test('允许单个带说明的 Mermaid 图，保留原有语法和画布类型约束',()=>{
  for(const text of [source,block('mermaid',source),'这是图。\n'+block('Mermaid',source)+'\n请检查。']){
    const graph=readDrawingReply(text,'circuit')
    assert.deepEqual(graph.nodes.map(n=>n.kind),['input','output'])
    assert.equal(graph.edges[0].label,'A')
    assert.throws(()=>readDrawingReply(text,'board'))
  }
  assert.equal(readDrawingReply(block('mermaid','graph TD; A{通过吗} --> B'),'free').nodes[0].kind,'decision')
  assert.throws(()=>readDrawingReply(block('mermaid',source+'\nclick A "bad"'),'circuit'))
})

test('不猜测多图、残缺图或嵌在脚本及数组中的候选，思考文字也计入总长度',()=>{
  for(const text of [
    json+'\n'+json,'两种方案：'+block('json',json)+'\n'+block('json',json),
    source+'\n'+json,source+'\n'+block('json',json),block('json',json)+'\n'+source,
    json.slice(0,-1),'{"a":'+json,'['+json+']','```json\n'+json,block('js',json),
    '<think>未完成\n'+json,'<think><think>嵌套</think>'+json,
    '<script>'+json+'</script>','run('+json+')','var data = '+json,
    '<think>'+'x'.repeat(32768)+'</think>'+json,'{'.repeat(32768),
  ])assert.throws(()=>readDrawingReply(text,'circuit'))
})

test('包装层不绕过后续节点、连线与隐私检查',()=>{
  for(const data of [
    {...plan,nodes:[{...node,text:'<script>bad</script>'}]},
    {...plan,nodes:[{...node,file:'secret'}]},
    {...plan,edges:[{from:'old1',to:'x',label:'A'}]},
    {...plan,nodes:[node,node]}
  ]){
    const wrapped='以下为结果：\n'+block('json',JSON.stringify(data))
    assert.deepEqual(readDrawingReply(wrapped,'circuit'),data)
    assert.throws(()=>buildDrawing(doc,wrapped,false))
  }
})
