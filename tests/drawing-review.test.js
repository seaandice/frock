import test from 'node:test'
import assert from 'node:assert/strict'
import {circuitCaption} from '../src/logicLabels.js'
import {makeLogicDoc} from '../src/logicModel.js'
import {buildDrawing,drawingNodes,drawingMessages} from '../src/ai/diagramPlan.js'
import {diagramTemplates} from '../src/ai/diagramTemplates.js'
import {correctionMessages,reviewDrawing} from '../src/ai/drawingReview.js'

const circuit=()=>makeLogicDoc('blank','circuit')
const plan=()=>structuredClone(diagramTemplates.circuit[0].plan)

test('小视图显示门名和左侧引脚，不能将公式尾部 B 当作符号',()=>{
  const cases=[
    ['输入A','input','A'],['输入 B','input','B'],['异或门 XOR S = A ⊕ B','gate','XOR'],
    ['与门 AND C = A · B','gate','AND'],['和 S = A ⊕ B','output','S'],
    ['进位 C = A · B','output','C'],['S=A⊕B','output','S'],
    ['输出 Sum｜本位和','output','Sum'],['输出 Cout（进位）','output','Cout'],
    ['异或门 XOR ①','gate','XOR①'],['同或门','gate','XNOR']
  ]
  for(const [label,role,symbol] of cases)assert.equal(circuitCaption(label,role)?.symbol,symbol)
  assert.equal(circuitCaption('A ⊕ B','output'),null)
  assert.equal(circuitCaption('去往 B','decision'),null)
})

test('模型把门名与公式分字段返回时，保留两者并按门运算',()=>{
  const half=plan()
  Object.assign(half.nodes[2],{title:'异或门 XOR',text:'S = A ⊕ B'})
  Object.assign(half.nodes[4],{title:'和 S',text:'A ⊕ B'})
  const graph=buildDrawing(circuit(),JSON.stringify(half))
  assert.match(graph.added.nodes[2].text,/XOR\nS = A ⊕ B/)
  assert.equal(graph.added.nodes[4].text,'和 S = A ⊕ B')
  assert.equal(reviewDrawing(graph,'半加器').truth.passed,4)
})

test('错误输入随修正请求发送，不转发原始回复、原图或内部身份信息',()=>{
  const base=makeLogicDoc('halfAdder')
  base.nodes[0].text='不应发给模型的原图'
  const bad=plan()
  bad.nodes[2].text='或门 OR'
  bad.summary='不应转发的摘要'
  const graph=buildDrawing(base,'<think>不应转发的草稿</think>'+JSON.stringify(bad))
  const q='画一个半加器'
  const review=reviewDrawing(graph,q)
  assert.deepEqual(review.failed,[{inputs:'1 1',expected:'0 1',actual:'1 1',ok:false}])
  const preview={...graph,base,review}
  const msgs=correctionMessages(base,q,false,undefined,preview)
  assert.deepEqual(msgs.slice(0,2),drawingMessages(base,q,false))
  assert.equal(msgs[2].role,'assistant')
  assert.equal(JSON.parse(msgs[2].content).nodes[2].text,'或门 OR')
  assert.match(msgs[3].content,/"inputs":"1 1","expected":"0 1","actual":"1 1"/)
  const raw=JSON.stringify(msgs)
  assert.doesNotMatch(raw,/不应|old1|fromNode|moyuLogic/)
  for(const node of graph.doc.nodes)assert.ok(!raw.includes(node.id))
  assert.throws(()=>correctionMessages({...base},q,false,undefined,preview),/原图已经变化/)
})

test('名称重复只在本地提醒，预览和添加后对焦新部分',()=>{
  const base=makeLogicDoc('halfAdder')
  const graph=buildDrawing(base,JSON.stringify(plan()))
  const review=reviewDrawing(graph,'半加器')
  assert.equal(review.repeated,true)
  assert.deepEqual(review.issues,[])
  assert.deepEqual(drawingNodes(base),base.nodes)
  assert.deepEqual(drawingNodes(graph.doc),graph.added.nodes)
  assert.equal(graph.doc.nodes.length,12)
  assert.deepEqual(graph.doc.nodes.slice(0,6),base.nodes)
  assert.equal(reviewDrawing(buildDrawing(circuit(),JSON.stringify(plan())),'半加器').repeated,false)
})

test('增补请求只沿用已有引用范围，修正保留匿名别名，不可取消引用后误发',()=>{
  const base=makeLogicDoc('halfAdder')
  const q='接到已有的异或门'
  const extra={nodes:[{id:'n1',kind:'output',text:'输出 Y'}],edges:[{from:'old3',to:'n1'}]}
  const graph=buildDrawing(base,JSON.stringify(extra),true)
  const review=reviewDrawing(graph,q,true)
  const preview={...graph,base,review}
  assert.deepEqual(drawingNodes(graph.doc),[base.nodes[2],...graph.added.nodes])
  assert.equal(review.issues.length,1)
  const msgs=correctionMessages(base,q,true,undefined,preview)
  assert.equal(JSON.parse(msgs[2].content).edges[0].from,'old3')
  assert.equal(JSON.stringify(msgs).includes(base.nodes[2].id),false)
  assert.throws(()=>correctionMessages(base,q,false,undefined,preview),/参考范围/)
  const standalone=buildDrawing(base,JSON.stringify(plan()),true)
  assert.match(reviewDrawing(standalone,q,true).issues[0],/没有接到原图/)
})

test('未连接的白板卡片、单分支判断与缺失标注分别提示，不执行电路验证',()=>{
  const board=buildDrawing({nodes:[],edges:[]},JSON.stringify({nodes:[{id:'x',text:'观察'},{id:'y',text:'记录'}],edges:[]}))
  assert.match(reviewDrawing(board,'半加器').issues[0],/2 个新增节点没有连线/)
  const flow=buildDrawing(makeLogicDoc('blank','free'),JSON.stringify({
    nodes:[{id:'x',kind:'decision',text:'通过？'},{id:'y',kind:'step',text:'结束'}],
    edges:[{from:'x',to:'y'}]
  }))
  const {truth,issues}=reviewDrawing(flow,'检查')
  assert.equal(truth,null)
  assert.match(issues.join(''),/缺少分支.*缺少标注/)
})
