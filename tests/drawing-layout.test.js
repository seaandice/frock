import test from 'node:test'
import assert from 'node:assert/strict'
import {makeLogicDoc,arrangeLogic} from '../src/logicModel.js'
import {logicRoutes} from '../src/logicRoutes.js'
import {buildDrawing} from '../src/ai/diagramPlan.js'
import {diagramTemplates} from '../src/ai/diagramTemplates.js'
import {applyPlan} from '../src/ai/canvasPlan.js'

function checkWires(doc) {
  const lines=[]
  const routes=logicRoutes(doc.nodes,doc.edges)
  for(const edge of doc.edges){
    const path=routes.get(edge.id)
    assert.equal(path.label?.text,edge.label)
    for(const [[x,y],[u,v]] of path.segments){
      assert.ok(x===u||y===v)
      const box=[Math.min(x,u),Math.min(y,v),Math.max(x,u),Math.max(y,v)]
      for(const n of doc.nodes){
        if(n.id===edge.fromNode||n.id===edge.toNode)continue
        assert.ok(n.x>=box[2]||n.x+n.width<=box[0]||n.y>=box[3]||n.y+n.height<=box[1],n.text)
      }
      for(const [id,[l,t,r,b]] of lines){
        if(id===edge.id)continue
        const [left,top,right,bottom]=box
        assert.ok(left>=r||right<=l||top>=b||bottom<=t,'导线交叉')
        if(l===r&&l===left&&left===right)assert.ok(top>=b||bottom<=t,'垂直导线重合')
        if(t===b&&t===top&&top===bottom)assert.ok(left>=r||right<=l,'水平导线重合')
      }
      lines.push([edge.id,box])
    }
  }
}

test('同一电路按不同顺序返回节点，接线和标注仍清晰，节点顺序与身份保留',()=>{
  for(const {plan} of diagramTemplates.circuit){
    for(const nodes of [plan.nodes,[...plan.nodes].reverse(),[...plan.nodes].sort((a,b)=>a.kind.localeCompare(b.kind))]){
      const raw=JSON.stringify({...plan,nodes})
      const {doc}=buildDrawing(makeLogicDoc('blank','circuit'),raw)
      assert.deepEqual(doc.nodes.map(n=>n.text),nodes.map(n=>n.text))
      assert.deepEqual(arrangeLogic(doc),doc)
      checkWires(doc)
    }
  }
})

test('非模板多门电路正确避让交叉线，长信号在有限空间中可见且原文保留',()=>{
  const nodes=[['gate','与门 AND'],['input','输入 A'],['gate','非门 NOT'],['output','输出 S'],
    ['input','输入 B'],['gate','或门 OR'],['input','使能 EN'],['gate','异或门 XOR']]
    .map(([kind,text],i)=>({id:'n'+i,kind,text}))
  const edges=[[1,0,'A'],[4,0,'B'],[0,5,'P = A ∧ B'],[1,2,'A'],[2,5,'N = ¬A'],
    [6,7,'EN'],[5,7,'M = P ∨ N'],[7,3,'S = M ⊕ EN']]
    .map(([a,b,label])=>({from:'n'+a,to:'n'+b,label}))
  checkWires(buildDrawing(makeLogicDoc('blank','circuit'),JSON.stringify({nodes,edges})).doc)
  const half=makeLogicDoc('halfAdder')
  const text='由两个二进制输入信号共同计算输出的结果'
  for(const edge of half.edges)edge.label=text
  const routes=logicRoutes(half.nodes,half.edges)
  for(const edge of half.edges){
    const label=routes.get(edge.id).label
    assert.ok(label.text===text||label.text.endsWith('…'))
    assert.equal(edge.label,text)
    for(const n of half.nodes)assert.ok(label.x+label.width/2<=n.x||label.x-label.width/2>=n.x+n.width||
      label.y+label.height/2<=n.y||label.y-label.height/2>=n.y+n.height)
  }
})

const card=id=>({id,title:id,text:'正文'})
const link=(from,to,label='联系')=>({from,to,label})
test('白板先分支后汇合，长标注有空间，汇合点在最远的上游卡片之后',()=>{
  const plan={
    nodes:['汇合','根','甲','乙','乙二'].map(card),
    edges:[link('甲','汇合'),link('根','甲','观察输入中哪些信号发生了变化'),link('根','乙'),link('乙','乙二'),link('乙二','汇合')]
  }
  const {nodes}=applyPlan({nodes:[],edges:[]},plan).added
  const [root,a,b,second,merge]=nodes
  assert.equal(a.x,b.x)
  assert.ok(a.x-root.x-root.width>180)
  assert.equal(root.y,(a.y+b.y)/2)
  assert.ok(merge.x>second.x+second.width)
  assert.equal(merge.y,(a.y+second.y)/2)
})

test('向已有长列补一张卡时，跳过全部占位，不移动旧卡',()=>{
  const nodes=Array.from({length:420},(_,i)=>({id:'x'+i,x:336,y:i*184,width:240,height:140}))
  const plan={nodes:[card('new')],edges:[link('root','new')]}
  const root={id:'root',x:0,y:0,width:240,height:140}
  const doc={nodes:[root,...nodes],edges:[]}
  const before=structuredClone(doc)
  const result=applyPlan(doc,plan)
  assert.ok(result.added.nodes[0].y>=nodes.at(-1).y+140)
  assert.deepEqual(doc,before)
})

test('全加器的节点和接线顺序同时变化时也保留标注并避免交叉',()=>{
  const {plan}=diagramTemplates.circuit.find(t=>t.id==='fullAdder')
  // A fixed seed keeps failures reproducible between test runs.
  let seed=473
  function shuffle(items){
    const a=[...items]
    for(let i=a.length-1;i>0;i--){
      seed=(Math.imul(1664525,seed)+1013904223)>>>0
      const j=Math.floor(seed/2**32*(i+1))
      const tmp=a[j]
      a[j]=a[i]
      a[i]=tmp
    }
    return a
  }
  for(const mixWires of [false,true]){
    for(let i=0;i<100;i++){
      const nodes=shuffle(plan.nodes),edges=mixWires?shuffle(plan.edges):plan.edges
      const raw=JSON.stringify({nodes,edges})
      const {doc}=buildDrawing(makeLogicDoc('blank','circuit'),raw)
      checkWires(doc)
      assert.deepEqual(doc.nodes.map(n=>n.text),nodes.map(n=>n.text))
      assert.deepEqual(doc.edges.map(e=>e.label),edges.map(e=>e.label))
    }
  }
})
