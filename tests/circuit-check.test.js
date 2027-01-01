import test from 'node:test'
import assert from 'node:assert/strict'
import {buildDrawing} from '../src/ai/diagramPlan.js'
import {diagramTemplates} from '../src/ai/diagramTemplates.js'
import {checkCircuit} from '../src/ai/circuitCheck.js'
import {makeLogicDoc} from '../src/logicModel.js'

const empty=()=>makeLogicDoc('blank','circuit')
function half(modify,question='画一个半加器'){
  const plan=structuredClone(diagramTemplates.circuit[0].plan)
  modify(plan)
  return checkCircuit(buildDrawing(empty(),JSON.stringify(plan)),question)
}

test('四种基本电路验证每一组输入，结果按固定引脚顺序列出，不修改预览',()=>{
  const totals=[4,8,8,4]
  for(const [i,sample] of diagramTemplates.circuit.entries()){
    const added=buildDrawing(empty(),JSON.stringify(sample.plan))
    const before=structuredClone(added)
    for(const question of [sample.label,sample.prompt]){
      const {truth,warnings}=checkCircuit(added,question)
      assert.deepEqual(warnings,[])
      assert.equal(truth.name,sample.label)
      assert.equal(truth.total,totals[i])
      assert.equal(truth.passed,truth.total)
      assert.equal(new Set(truth.rows.map(r=>r.inputs)).size,truth.total)
      assert.ok(truth.rows.every(r=>r.ok&&r.expected===r.actual))
    }
    assert.deepEqual(added,before)
  }
  const {truth}=half(()=>{})
  assert.deepEqual(truth.inputNames,['A','B'])
  assert.deepEqual(truth.outputNames,['S','C'])
  assert.deepEqual(truth.rows.map(r=>r.expected),['0 0','1 0','1 0','0 1'])
})

test('接线按实际起终点计算，公式再正确也不能掩盖输出接反和逻辑门选错',()=>{
  const swapped=half(({edges})=>{
    edges[4].to='n6'
    edges[5].to='n5'
  })
  assert.equal(swapped.truth.passed,1)
  assert.match(swapped.warnings[0],/3 组/)
  assert.deepEqual(swapped.truth.rows[3],{inputs:'1 1',expected:'0 1',actual:'1 0',ok:false})
  const wrong=half(({nodes})=>{nodes[2].text='或门 OR'})
  assert.equal(wrong.truth.passed,3)
  assert.deepEqual(wrong.truth.rows.filter(row=>!row.ok).map(row=>row.inputs),['1 1'])
})

test('缺线、孤立、反向、回路都不标记通过，提示对应位置',()=>{
  for(const [modify,match] of [
    [p=>p.edges.splice(2,1),/与门 AND.*两路输入/],
    [p=>p.nodes.push({id:'n7',kind:'gate',text:'非门 NOT'}),/非门 NOT.*没有接线/],
    [p=>{p.edges[0].from='n3';p.edges[0].to='n1'},/输入 A.*方向/],
    [p=>p.edges.push({from:'n3',to:'n4'},{from:'n4',to:'n3'}),/回路/],
    [p=>{p.edges.length=4;p.nodes.length=4},/没有输出端/],
  ]){
    const result=half(modify)
    assert.equal(result.truth,null)
    assert.match(result.warnings.join(' '),match)
  }
})

test('支持常用引脚和门名，冲突命名或未知模块不猜测运算',()=>{
  const result=half(({nodes})=>{
    const labels=['Input A','输入B','异或门','and1','SUM','Carry']
    nodes.forEach((n,i)=>{n.text=labels[i]})
  },'half-adder')
  assert.equal(result.truth.passed,4)
  const full=structuredClone(diagramTemplates.circuit[1].plan)
  for(const node of full.nodes){
    if(node.text==='进位 CI')node.text='Cin'
    if(node.text==='进位 CO')node.text='C_out'
  }
  assert.equal(checkCircuit(buildDrawing(empty(),JSON.stringify(full)),'full adder').truth.passed,8)
  for(const name of ['未知芯片','异或门 AND','unknown()']){
    const {truth,warnings}=half(({nodes})=>{nodes[2].text=name})
    assert.equal(truth,null)
    assert.match(warnings[0],/无法验证/)
  }
  assert.equal(half(({nodes})=>{nodes[0].text='B'}).truth,null)
})

test('不把增补、时序图、非目标电路或其他画布误判为半加器',()=>{
  const expected={warnings:[],truth:null}
  for(const prompt of ['画电路','画四位全加器','扩展我的半加器','画时序电路','半加器与半减器对比','']){
    assert.deepEqual(half(()=>{},prompt),expected)
  }
  const extra={nodes:[{id:'n1',kind:'gate',text:'非门 NOT'}],edges:[{from:'old5',to:'n1',label:'S'}]}
  const base=makeLogicDoc('halfAdder','circuit')
  assert.deepEqual(checkCircuit(buildDrawing(base,JSON.stringify(extra),true),'半加器'),expected)
  const flow=makeLogicDoc('flow','free')
  assert.deepEqual(checkCircuit({doc:flow,added:flow},'半加器'),expected)
  assert.deepEqual(half(p=>p.edges.push({from:'n3',to:'n4'},{from:'n4',to:'n3'}),'反馈电路'),expected)
})

test('支持编号门、附注和等号前的引脚名，不能从公式推测未命名的门',()=>{
  for(const sum of ['输出 Sum｜本位和','和 S = A ⊕ B']){
    const checked=half(({nodes})=>{
      const labels=['输入 A','输入 B','异或门 XOR ①','与门 AND ②',sum,'输出 Cout（进位）']
      nodes.forEach((n,i)=>{n.text=labels[i]})
    })
    assert.equal(checked.truth.passed,4)
  }
  const formula=half(({nodes})=>{nodes[2].text='未知模块 = A XOR B'})
  assert.equal(formula.truth,null)
  assert.match(formula.warnings[0],/无法验证/)
})

test('两个半加器黑盒组成的八节点全加器提示展开内部接线',()=>{
  const plan={
    nodes:['输入 A','输入 B','进位 Cin','半加器 ①','HA2','或门 OR','输出 Sum｜本位和','输出 Cout（进位）']
      .map((text,i)=>({id:'n'+(i+1),kind:i<3?'input':i<6?'gate':'output',text})),
    edges:[[1,4],[2,4],[4,5],[3,5],[4,6],[5,6],[5,7],[6,8]]
      .map(([from,to])=>({from:'n'+from,to:'n'+to})),
  }
  for(const label of ['半加器 ①','HA1','Half Adder 1']){
    plan.nodes[3].text=label
    plan.nodes[4].text='加法模块'
    const preview=buildDrawing(empty(),JSON.stringify(plan))
    const {warnings,truth}=checkCircuit(preview,'用两个半加器和一个或门画一个全加器')
    assert.equal(truth,null)
    assert.match(warnings[0],/半加器模块未展开.*无法验证全加器.*异或门和与门/)
  }
})

test('输出端用作中继时，即使计算结果会碰巧相等也不声称验证通过',()=>{
  const {truth,warnings}=half(({nodes,edges})=>{
    // A ∧ B ∧ ¬(A ⊕ B) still equals A ∧ B, but the new wire incorrectly
    // starts at the final S output rather than branching at the XOR gate.
    nodes.push({id:'n7',kind:'gate',text:'非门 NOT'})
    edges.push({from:'n5',to:'n7'},{from:'n7',to:'n4'})
  })
  assert.equal(truth,null)
  assert.match(warnings[0],/和 S.*输出端.*分支/)
})
