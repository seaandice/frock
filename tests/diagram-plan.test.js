import test from 'node:test'
import assert from 'node:assert/strict'
import {parseCanvas} from '../src/canvas.js'
import {makeLogicDoc} from '../src/logicModel.js'
import {buildDrawing,diagramContext,diagramKind,drawingMessages} from '../src/ai/diagramPlan.js'

const blank={nodes:[],edges:[]}
const card={id:'n1',kind:'card',title:'复述',text:'**合上笔记**讲出要点。',color:'5'}
const link=(from,to,label='')=>({from,to,label})
const request=(nodes,edges=[],summary='新增练习')=>JSON.stringify({summary,nodes,edges})
const circuit=makeLogicDoc('blank','circuit')
const signal={id:'n1',kind:'gate',text:'非门 NOT'}
const answer={id:'n2',kind:'output',text:'输出 Y'}
const halfAdder=request([
  ['A','input','输入 A'],['B','input','输入 B'],['X','gate','异或门 XOR'],
  ['Y','gate','与门 AND'],['S','output','和 S'],['C','output','进位 C']
].map(([id,kind,text])=>({id,kind,text})),[
  link('A','X','A'),link('A','Y','A'),link('B','X','B'),link('B','Y','B'),
  link('X','S','S = A ⊕ B'),link('Y','C','C = A ∧ B')
],'半加器')

test('只在明确引用后提供当前图的有限文字、匿名节点编号和可见连线',()=>{
  const doc={
    file:'/Users/foo/secret.md',
    nodes:[
      {type:'file',id:'hidden',file:'/Users/foo/secret.md',moyuTitle:'机密'},
      {type:'link',id:'url',url:'https://example.org/token'},
      {type:'text',id:'real1',text:'复习 [笔记](/Users/foo/secret.md) /Users/foo/books',moyuMarkdown:'secret.md'},
      {type:'group',id:'real2',label:'题目',moyuNote:{text:'长'.repeat(400)},x:12345678},
      ...Array.from({length:50},(_,i)=>({type:'text',id:'item'+i,text:'第'+i+'题'})),
    ],
    edges:[
      {fromNode:'hidden',toNode:'real2',label:'机密'},
      ...Array.from({length:85},()=>({fromNode:'real1',toNode:'real2',label:'去做题'}))
    ]
  }
  for(const share of [undefined,false,'true']){
    const msg=drawingMessages(doc,'帮我画图',share)
    assert.equal(msg[1].content,'帮我画图')
    assert.doesNotMatch(JSON.stringify(msg),/复习|第0题|real1|old1/)
  }
  const ctx=diagramContext(doc)
  assert.equal(ctx.nodes.length,40)
  assert.equal(ctx.edges.length,80)
  assert.deepEqual(ctx.nodes.slice(0,2).map(n=>n.id),['old1','old2'])
  assert.equal(ctx.nodes[1].text.length,160)
  assert.deepEqual(ctx.edges[0],link('old1','old2','去做题'))
  const msg=drawingMessages(doc,'帮我画图',true)
  assert.ok(msg[1].content.endsWith(JSON.stringify(ctx)))
  assert.doesNotMatch(JSON.stringify(msg),/secret|12345678|Users|foo|example\.org|real1|real2|机密|第49题/)
  assert.throws(()=>drawingMessages(doc,' '))
})

test('电路图生成可编辑的逻辑门、正交信号与公式，原图及模式保留',()=>{
  assert.equal(diagramKind({moyuDiagram:'logic'}),'circuit')
  assert.match(drawingMessages(circuit,'半加器')[0].content,/信号/)
  const result=buildDrawing(circuit,'```json\n'+halfAdder+'\n```')
  assert.equal(result.summary,'半加器')
  const graph=parseCanvas(result.doc)
  assert.equal(graph.moyuLogicMode,'circuit')
  assert.equal(graph.nodes.length,6)
  assert.equal(graph.nodes[0].x,graph.nodes[1].x)
  assert.equal(graph.nodes[2].y,graph.nodes[3].y)
  assert.deepEqual(graph.nodes.map(n=>n.moyuLogic),['input','input','gate','gate','output','output'])
  assert.ok(graph.edges.every(e=>e.moyuRoute==='elbow'&&e.label))
  assert.equal(graph.edges.at(-1).label,'C = A ∧ B')
  const before=structuredClone(graph)
  const extension=request([signal,answer],[link('old5','n1','S'),link('n1','n2','Y = ¬S')])
  const {doc,added}=buildDrawing(graph,extension,true)
  assert.deepEqual(graph,before)
  assert.equal(doc.nodes[0],graph.nodes[0])
  assert.equal(doc.edges[0],graph.edges[0])
  assert.equal(added.edges[0].fromNode,graph.nodes[4].id)
  assert.equal(added.edges[0].toNode,added.nodes[0].id)
  assert.equal(added.edges[1].toNode,added.nodes[1].id)
  // S is on the left of the half adder. Its extension should not cross the entire drawing.
  const [gate,output]=added.nodes
  assert.ok(output.x+output.width<gate.x)
  assert.ok(gate.x+gate.width<graph.nodes[4].x)
  assert.equal(gate.y+gate.height/2,graph.nodes[4].y+graph.nodes[4].height/2)
  const right=buildDrawing(graph,request([signal],[link('old6','n1','C')]),true)
  assert.ok(right.added.nodes[0].x>graph.nodes[5].x+graph.nodes[5].width)
  assert.equal(parseCanvas(doc).nodes.length,8)
  assert.throws(()=>buildDrawing(graph,extension))
})

test('白板使用原生卡片和曲线，已有节点与模型重名也不会连错',()=>{
  const seed=buildDrawing(blank,request([card])).doc
  seed.nodes[0].id='n1'
  const root={...seed,untouched:{tag:1}}
  const reply=request([card,{id:'n2',text:'检查遗漏'}],[link('old1','n1','开始'),link('n1','n2','复盘')])
  const {doc,added}=buildDrawing(root,reply,true)
  assert.equal(diagramKind(doc),'board')
  assert.equal(doc.untouched,root.untouched)
  assert.equal(doc.nodes[0],root.nodes[0])
  assert.equal(added.edges[0].fromNode,'n1')
  assert.equal(added.edges[0].toNode,added.nodes[0].id)
  assert.equal(added.nodes[0].moyuTitle,card.title)
  assert.equal(added.nodes[0].text,card.text)
  assert.equal(added.nodes[0].color,card.color)
  assert.ok(added.edges.every(e=>e.moyuRoute==='curve'))
  assert.equal(parseCanvas(doc).nodes.length,3)
})

test('旧版自由画布支持判断分支，逻辑图兼容安全的 Mermaid 子集',()=>{
  const free=makeLogicDoc('blank','free')
  assert.match(drawingMessages(free,'练习')[0].content,/条件和去向/)
  const {doc}=buildDrawing(free,'```mermaid\nflowchart LR\nA{理解吗} -->|否| B[复习]\nA -->|是| C[练习]\n```')
  assert.equal(diagramKind(doc),'free')
  assert.equal(doc.nodes[0].moyuLogic,'decision')
  assert.ok(doc.edges.every(e=>e.moyuRoute==='curve'))
  assert.deepEqual(doc.edges.map(e=>e.label),['否','是'])
  const next=buildDrawing(doc,request([{id:'finish',kind:'topic',text:'自测'}],[link('old3','finish','复述')]),true)
  assert.equal(next.added.edges[0].fromNode,doc.nodes[2].id)
  assert.equal(next.added.nodes[0].moyuLogic,'topic')
  assert.equal(buildDrawing(circuit,'graph LR; A --> B').added.nodes[1].moyuLogic,'output')
  assert.throws(()=>buildDrawing(free,'graph LR;A-->B;click A "https://example.org"'))
  assert.throws(()=>buildDrawing(blank,'graph LR; A --> B'))
})

test('不接受越权连接、重复连线、错误类型、嵌入内容或超过上限的回复',()=>{
  const doc=makeLogicDoc('halfAdder')
  const before=structuredClone(doc)
  for(const reply of [
    '','{}','not json','x'.repeat(32769),request([]),request([card]),request([signal,signal]),
    request([{...signal,id:'old4'}]),request([{...signal,text:' '}]),request([{...signal,kind:'__proto__'}]),
    request([{...signal,kind:{toString:null}}]),request([{...signal,file:'secret.md'}]),
    request([{...signal,text:'<script>bad</script>'}]),request([signal],[link('n1',doc.nodes[0].id)]),
    request([signal],[link('old1','old2')]),request([signal],[link('n1','n1')]),
    request([signal],[link('n1','old7')]),request([signal],[link('n1','old1'),link('n1','old1')]),
    request(Array.from({length:25},(_,i)=>({...signal,id:'s'+i}))),
    request([signal],Array.from({length:49},()=>link('old1','n1')))
  ])assert.throws(()=>buildDrawing(doc,reply,true),/[\u4e00-\u9fff]/)
  assert.throws(()=>buildDrawing(blank,request([{...card,text:'![follow](file:///Users/hidden)'}])))
  assert.throws(()=>buildDrawing(blank,request(Array.from({length:13},(_,i)=>({...card,id:'c'+i})))))
  assert.deepEqual(doc,before)
})
