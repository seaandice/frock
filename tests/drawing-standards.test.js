import test from 'node:test'
import assert from 'node:assert/strict'
import {makeLogicDoc} from '../src/logicModel.js'
import {messagesFor} from '../src/ai/assistant.js'
import {diagramTemplates} from '../src/ai/diagramTemplates.js'
import {defaultStandard,standardFor,templateFor} from '../src/ai/drawingStandards.js'
import {buildDrawing,drawingMessages} from '../src/ai/diagramPlan.js'

const blank=kind=>kind==='board'?{nodes:[],edges:[]}:makeLogicDoc('blank',kind)
const prefs={circuit:{rules:'用下标区分每个输出端',template:'mux2'},board:{rules:'先写观察结果',template:'experiment'}}

test('自动匹配示例，AI 收到所选模板的实际节点和连线',()=>{
  for(const [kind,templates] of Object.entries(diagramTemplates)){
    const settings=defaultStandard(kind)
    for(const sample of templates){
      assert.equal(templateFor(kind,sample.prompt,settings).id,sample.id)
      const [system,user]=drawingMessages(blank(kind),sample.prompt,false,settings)
      assert.equal(user.content,sample.prompt)
      assert.ok(system.content.includes(JSON.stringify(sample.plan)),sample.id)
      assert.ok(system.content.includes(settings.rules))
      for(const other of templates)if(other!==sample)assert.ok(!system.content.includes(JSON.stringify(other.plan)))
    }
  }
  assert.equal(templateFor('circuit','画全加器，两级半加器',defaultStandard('circuit')).id,'fullAdder')
  assert.equal(templateFor('circuit','画一个两位加法器',defaultStandard('circuit')).id,'halfAdder')
})

test('每类独立设置，固定模板可临时关闭且不引用现有图形',()=>{
  const opts=standardFor('circuit',prefs)
  const doc=makeLogicDoc('halfAdder','circuit')
  doc.nodes[0].text='仅本地的信号'
  const system=drawingMessages(doc,'画半加器',false,opts)[0].content
  assert.match(system,/用下标区分每个输出端/)
  assert.match(system,/参考模板「二选一选择器」/)
  assert.doesNotMatch(system,/先写观察结果|仅本地的信号|参考模板「半加器」/)
  const messages=drawingMessages(doc,'画半加器',true,{...opts,template:'none'})
  assert.doesNotMatch(messages[0].content,/参考模板|D0 ∧ N/)
  assert.match(messages[1].content,/仅本地的信号/)
  assert.equal(prefs.circuit.template,'mux2')
  assert.deepEqual(standardFor('free',prefs),defaultStandard('free'))
  assert.deepEqual(standardFor('board',{board:{template:'mux2',spacing:'???',rules:42,checkLabels:0}}),defaultStandard('board'))
  assert.equal(standardFor('board',{board:{rules:'中'.repeat(980)}}).rules.length,800)
  assert.equal(standardFor('board',{board:{rules:''}}).rules,'')
})

test('间距只作用于新增节点，白板、自由逻辑图和电路均有实际效果',()=>{
  for(const [kind,templates] of Object.entries(diagramTemplates)){
    const reply=JSON.stringify(templates[0].plan)
    const original=buildDrawing(blank(kind),reply).doc
    const before=structuredClone(original)
    const widths=['standard','loose','wide'].map(spacing=>{
      const {added,doc}=buildDrawing(original,reply,false,{spacing})
      assert.deepEqual(doc.nodes.slice(0,original.nodes.length),before.nodes)
      assert.deepEqual(doc.edges.slice(0,original.edges.length),before.edges)
      assert.deepEqual(added.nodes.map(n=>[n.width,n.height]),before.nodes.map(n=>[n.width,n.height]))
      return Math.max(...added.nodes.map(n=>n.x+n.width))-Math.min(...added.nodes.map(n=>n.x))
    })
    assert.ok(widths[2]>widths[1]&&widths[1]>widths[0],kind+' '+widths.join(' '))
    assert.deepEqual(original,before)
  }
})

test('缺少标注的连线只提示，不阻止预览，且可关闭检查',()=>{
  const example=structuredClone(diagramTemplates.circuit[0].plan)
  delete example.edges[0].label
  example.edges[2].label='  '
  const preview=buildDrawing(blank('circuit'),JSON.stringify(example))
  assert.equal(preview.missingLabels,2)
  assert.equal(preview.added.edges.length,6)
  assert.equal(buildDrawing(blank('circuit'),JSON.stringify(example),false,{checkLabels:false}).missingLabels,0)
})

test('白板助手绘图遵循白板设置，普通对话不携带模板和标准',()=>{
  const board=standardFor('board',prefs)
  const spec=messagesFor({task:'draw',question:'安排流程'},[],board)[0].content
  assert.match(spec,/先写观察结果/)
  assert.match(spec,/参考模板「实验流程」/)
  assert.doesNotMatch(spec,/用下标区分每个输出端/)
  assert.doesNotMatch(messagesFor({task:'summary',question:'总结'},[],board)[0].content,/参考模板|先写观察结果/)
})
