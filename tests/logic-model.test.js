import test from 'node:test'
import assert from 'node:assert/strict'
import {parseCanvas} from '../src/canvas.js'
import {makeLogicDoc, makeLogicNode, arrangeLogic, importLogic, logicMode} from '../src/logicModel.js'

const mermaid = `flowchart LR
    A((输入 A))
    B((输入 B))

    XOR["异或门 XOR"]
    AND["与门 AND"]

    S["和 S"]
    C["进位 C"]

    A -->|A| XOR
    B -->|B| XOR

    A -->|A| AND
    B -->|B| AND

    XOR -->|"S = A ⊕ B"| S
    AND -->|"C = A ∧ B"| C

    classDef input fill:#e8f1fc,stroke:#5285c4,color:#203b60
    classDef gate fill:#f1ecfa,stroke:#9171c5,color:#49356b
    classDef output fill:#e5f4eb,stroke:#57996c,color:#245538

    class A,B input
    class XOR,AND gate
    class S,C output`

function verifyHalfAdder(doc) {
  assert.equal(doc.moyuDiagram,'logic')
  const byId = new Map(doc.nodes.map(n => [n.id, n.text]))
  const point = title => doc.nodes.find(n => n.text===title)
  assert.equal(byId.size,6)
  assert.deepEqual(doc.edges.map(e => [byId.get(e.fromNode),e.label,byId.get(e.toNode)]), [
    ['输入 A','A','异或门 XOR'],['输入 B','B','异或门 XOR'],
    ['输入 A','A','与门 AND'],['输入 B','B','与门 AND'],
    ['异或门 XOR','S = A ⊕ B','和 S'],['与门 AND','C = A ∧ B','进位 C'],
  ])
  assert.ok(doc.edges.every(e => e.moyuRoute==='elbow'))
  const a=point('输入 A'), b=point('输入 B'), xor=point('异或门 XOR'), and=point('与门 AND')
  const sum=point('和 S'), carry=point('进位 C')
  assert.equal(a.x,b.x)
  assert.equal(xor.y,and.y)
  assert.ok(a.y+a.height<xor.y && b.y>and.y+and.height)
  assert.ok(sum.x+sum.width+100<=xor.x && and.x+and.width+100<=carry.x)
  assert.equal(xor.x+xor.width/2 + and.x+and.width/2, 2*a.x+a.width)
  assert.deepEqual([a,b,xor,and,sum,carry].map(p => p.moyuLogic),
    ['input','input','gate','gate','output','output'])
  assert.equal(parseCanvas(JSON.stringify(doc)).moyuDiagram,'logic')
}

function noCollisions(doc) {
  for (const [i,a] of doc.nodes.entries()) {
    assert.ok(Number.isSafeInteger(a.x) && Number.isSafeInteger(a.y))
    for (const b of doc.nodes.slice(i+1)) {
      assert.ok(a.x+a.width < b.x || b.x+b.width < a.x || a.y+a.height < b.y || b.y+b.height < a.y,
        a.text+' / '+b.text)
    }
  }
}

test('空白图和半加器使用现有画布格式，角色、公式与相对位置可以往返',()=>{
  assert.deepEqual(makeLogicDoc('blank'),{moyuDiagram:'logic',nodes:[],edges:[]})
  assert.throws(()=>makeLogicDoc('broken'))
  const node=makeLogicNode('input','X',-11.1,12.3)
  assert.equal(node.x,-11)
  assert.equal(node.y,12)
  assert.equal(node.width,node.height)
  assert.throws(()=>makeLogicNode('unknown','?'))
  const doc = makeLogicDoc('halfAdder')
  verifyHalfAdder(doc)
  noCollisions(doc)
  assert.deepEqual(arrangeLogic(doc),doc)
  assert.notEqual(makeLogicDoc('halfAdder').nodes[0].id,doc.nodes[0].id)
})

test('示例 Mermaid 含样式、代码围栏或直接声明节点时保持同一菱形电路',()=>{
  verifyHalfAdder(importLogic(mermaid))
  verifyHalfAdder(importLogic('```mermaid\r\n'+mermaid.replaceAll('\n','\r\n')+'\r\n```'))
  verifyHalfAdder(importLogic(`graph TD
    A((输入 A)) -->|A| XOR["异或门 XOR"]
    B((输入 B)) -->|B| XOR
    A -->|A| AND["与门 AND"]
    B -->|B| AND
    XOR -->|"S = A ⊕ B"| S["和 S"]
    AND -->|"C = A ∧ B"| C["进位 C"]`))
})

test('链路、独立节点、闭环与非 ASCII 标识符可以共存',()=>{
  const doc=importLogic(`graph LR; A["a;b"]:::input -->门(计算) -- 标注 --> 结果:::output
    %% 注释
    门 --> A
    独立-节点["保留 | 与空格"]
    class 门 gate`)
  assert.deepEqual(doc.nodes.map(n=>n.text),['a;b','计算','结果','保留 | 与空格'])
  assert.deepEqual(doc.nodes.map(n=>n.moyuLogic),['input','gate','output','gate'])
  assert.deepEqual(doc.edges.map(e=>e.label),['','标注',''])
  noCollisions(doc)
})

test('整理只更新节点位置，适应不同尺寸、重复边、自环与不相连的子图',()=>{
  const doc=makeLogicDoc('halfAdder')
  doc.extra={z:true}
  for (let i=0;i<75;i++) {
    const p=makeLogicNode('gate','节点 '+i,-99,22)
    p.width=50+(i*31)%440
    p.height=70+(i*17)%132
    p.metadata={index:i}
    doc.nodes.push(p)
    if (i%16) doc.edges.push({id:'wire'+i,fromNode:p.id,toNode:doc.nodes[6+i-1].id})
    if (i%4===2) doc.edges.push({id:'feedback'+i,fromNode:p.id,toNode:doc.nodes[6+i-i%16].id})
  }
  doc.edges.push({id:'dup',fromNode:doc.nodes[6].id,toNode:doc.nodes[7].id},
    {id:'self',fromNode:doc.nodes[8].id,toNode:doc.nodes[8].id})
  const before=structuredClone(doc)
  const arranged=arrangeLogic(doc)
  assert.deepEqual(doc,before)
  assert.deepEqual(arrangeLogic(doc),arranged)
  assert.deepEqual(arrangeLogic(arranged),arranged)
  assert.deepEqual({...arranged,nodes:arranged.nodes.map((node,i)=>({...node,x:doc.nodes[i].x,y:doc.nodes[i].y}))},before)
  noCollisions(arranged)
})

test('不能无损识别的语法和超过限制的输入应报错，不能导入残图',()=>{
  for (const raw of ['', 'sequenceDiagram\nA --> B','```mermaid\nflowchart LR\nA --> B','graph LR',
    'graph LR\nA -->', 'graph LR\nA --> B -->', 'graph LR\nA -->|缺少结束 B',
    'graph TD\nA((abc)', 'graph TD\nA --> B[A] --> B[X]', 'graph LR\nA --- B','graph LR\nA <--> B',
    'graph LR\nA --> B\nclick A "https://example.org"', 'graph LR\nA --> B\nclass C gate',
    'graph LR\nA --> B\nclassDef x fill:red --> C', 'graph LR\nA --> B\nclass A output\nclass A input',
    'graph LR\nA --> B\n%%{init: {}}%%', 'graph LR\nA --> B\nsubgraph 组\nA --> D\nend']) {
    assert.throws(()=>importLogic(raw),Error,raw)
  }
  assert.throws(()=>importLogic('a'.repeat(32769)),/过长/)
  assert.throws(()=>importLogic('graph TD\n'+Array.from({length:181},(_,i)=>'N'+i).join('\n')),/180/)
  assert.throws(()=>importLogic('graph TD\n'+'A-->B\n'.repeat(251)),/250/)
})

test('新建的两种模式明确保存，未设置模式的旧图依旧按电路图读取',()=>{
  const legacy={moyuDiagram:'logic',nodes:[],edges:[]}
  assert.equal(logicMode(parseCanvas(legacy)),'circuit')
  for (const mode of ['free','circuit']) {
    const doc=makeLogicDoc('blank',mode)
    assert.deepEqual(doc,{...legacy,moyuLogicMode:mode})
    assert.equal(logicMode(parseCanvas(JSON.stringify(doc))),mode)
  }
  assert.equal(logicMode(makeLogicDoc('halfAdder')),'circuit')
  assert.throws(()=>makeLogicDoc('flow','circuit'))
  assert.throws(()=>makeLogicDoc('halfAdder','free'))
  assert.throws(()=>makeLogicDoc('blank','unknown'))
})

test('学习复盘在自由画布上保留带条件的判断分支、回路和曲线',()=>{
  const doc=parseCanvas(JSON.stringify(makeLogicDoc('flow','free')))
  assert.equal(logicMode(doc),'free')
  assert.deepEqual(doc.nodes.map(n=>n.moyuLogic),['topic','step','decision','step','step'])
  const byId=new Map(doc.nodes.map(n=>[n.id,n.text]))
  assert.deepEqual(doc.edges.map(e=>[byId.get(e.fromNode),e.label,byId.get(e.toNode)]),[
    ['学习复盘','','合上笔记复述'],['合上笔记复述','','能讲清吗'],['能讲清吗','能','整理要点'],
    ['能讲清吗','不能','查漏补缺'],['查漏补缺','再试','合上笔记复述'],
  ])
  assert.ok(doc.edges.every(e=>e.moyuRoute==='curve'))
  noCollisions(doc)
  const arranged=arrangeLogic(doc)
  noCollisions(arranged)
  assert.equal(logicMode(arranged),'free')
  assert.deepEqual(arranged.edges,doc.edges)
  assert.deepEqual(arrangeLogic(arranged),arranged)
})

test('自由画布的 Mermaid 识别判断、主题、步骤和显式类型，保留条件与去向',()=>{
  const source=`flowchart LR
    A((学习复盘)) --> B[复述] --> C{"能讲清吗"}
    C -->|能| D(完成)
    C -- 不能 --> E[复习] --> B
    F:::decision -->|通过| D
    class E step`
  const doc=parseCanvas(JSON.stringify(importLogic(source,'free')))
  assert.equal(logicMode(doc),'free')
  assert.deepEqual(doc.nodes.map(n=>[n.moyuLogic,n.text]),[
    ['topic','学习复盘'],['step','复述'],['decision','能讲清吗'],['topic','完成'],['step','复习'],['decision','F'],
  ])
  const byId=new Map(doc.nodes.map(n=>[n.id,n.text]))
  assert.deepEqual(doc.edges.filter(e=>e.label).map(e=>[e.label,byId.get(e.toNode)]),
    [['能','完成'],['不能','复习'],['通过','完成']])
  assert.ok(doc.edges.every(e=>e.moyuRoute==='curve'))
  noCollisions(doc)
  assert.throws(()=>importLogic('graph TD; A{缺少右括号','free'))
  assert.throws(()=>importLogic('graph TD; A:::topic; class A step','free'))
  assert.throws(()=>importLogic('graph TD; A:::decision','circuit'))
  assert.throws(()=>importLogic('graph TD; A{判断}','circuit'))
})
