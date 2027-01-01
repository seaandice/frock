import test from 'node:test'
import assert from 'node:assert/strict'
import {makeLogicDoc} from '../src/logicModel.js'
import {logicRoutes} from '../src/logicRoutes.js'
import {diagramTemplates} from '../src/ai/diagramTemplates.js'
import {buildDrawing} from '../src/ai/diagramPlan.js'

function render(kind,example){
  const base=kind==='board'?{nodes:[],edges:[]}:makeLogicDoc('blank',kind)
  return buildDrawing(base,JSON.stringify(example.plan)).doc
}

test('所有绘图模板直接生成原生节点，连线具名，判断分支写明条件和去向',()=>{
  const ids=new Set()
  for(const [kind,examples] of Object.entries(diagramTemplates)){
    for(const example of examples){
      const {id,label,description,prompt,plan}=example
      assert.ok(id&&label&&description&&prompt&&plan.summary)
      assert.ok(!ids.has(id),id)
      ids.add(id)
      const {nodes,edges}=render(kind,example)
      assert.equal(nodes.length,plan.nodes.length,id)
      assert.equal(edges.length,plan.edges.length,id)
      assert.ok(edges.every(e=>e.label?.trim()),id)
      if(kind==='board'){
        assert.ok(nodes.every(n=>n.type==='text'&&n.moyuTitle&&n.text),id)
        continue
      }
      const paths=logicRoutes(nodes,edges,kind)
      for(const edge of edges)assert.equal(paths.get(edge.id)?.label?.text,edge.label,id+' '+edge.label)
      for(const n of nodes.filter(n=>n.moyuLogic==='decision')){
        const branches=edges.filter(e=>e.fromNode===n.id)
        assert.ok(branches.length>=2,id)
        for(const branch of branches)assert.match(branch.label,/.+ → .+/)
      }
    }
  }
})

test('半加器示例复现内置模板的节点、位置、信号和公式',()=>{
  function geometry({nodes,edges}){
    const ids=nodes.map(n=>n.id)
    return {
      nodes:nodes.map(({moyuLogic,text,x,y,width,height})=>({moyuLogic,text,x,y,width,height})),
      edges:edges.map(e=>[ids.indexOf(e.fromNode),ids.indexOf(e.toNode),e.label,e.moyuRoute]),
    }
  }
  assert.deepEqual(geometry(render('circuit',diagramTemplates.circuit[0])),
    geometry(makeLogicDoc('halfAdder','circuit')))
})

// Evaluate the actual wires and gates. Expectations use arithmetic and selection,
// independently of both the drawn topology and the text of the formulas.
const gates={NOT:a=>1-a,AND:(a,b)=>a&b,OR:(a,b)=>a|b,XOR:(a,b)=>a^b}
const pin=n=>n.text.split(' ').at(-1)
function simulate({nodes,edges},input){
  const values=new Map()
  const visit=id=>{
    if(values.has(id))return values.get(id)
    const node=nodes.find(n=>n.id===id),name=pin(node)
    const sources=edges.filter(e=>e.toNode===id)
    if(node.moyuLogic==='input'){
      assert.equal(sources.length,0)
      assert.ok(Object.hasOwn(input,name),name)
      return input[name]
    }
    const op=node.moyuLogic==='output'?x=>x:gates[name]
    assert.equal(sources.length,op.length,name)
    const result=op(...sources.map(source=>visit(source.fromNode)))
    values.set(id,result)
    return result
  }
  return Object.fromEntries(nodes.filter(n=>n.moyuLogic==='output').map(n=>[pin(n),visit(n.id)]))
}

for(const [id,inputs,expect] of [
  ['halfAdder',['A','B'],(a,b)=>({S:(a+b)%2,C:Math.floor((a+b)/2)})],
  ['fullAdder',['A','B','CI'],(a,b,c)=>({S:(a+b+c)%2,CO:Math.floor((a+b+c)/2)})],
  ['mux2',['D0','D1','S'],(a,b,s)=>({Y:s?b:a})],
  ['halfSubtractor',['A','B'],(a,b)=>({D:(a-b+2)%2,BO:Number(a<b)})],
]){
  test(id+' 按实际接线验证所有输入组合',()=>{
    const doc=render('circuit',diagramTemplates.circuit.find(t=>t.id===id))
    assert.deepEqual(doc.nodes.filter(n=>n.moyuLogic==='input').map(pin).sort(),inputs)
    for(let row=0;row<2**inputs.length;row++){
      const bits=inputs.map((_,i)=>(row>>i)&1)
      const input=Object.fromEntries(inputs.map((name,i)=>[name,bits[i]]))
      assert.deepEqual(simulate(doc,input),expect(...bits),JSON.stringify(input))
    }
  })
}
