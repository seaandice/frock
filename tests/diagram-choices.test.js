import test from 'node:test'
import assert from 'node:assert/strict'
import {chooseDiagram,diagramModes,diagramPayload,diagramTitle,newDiagram} from '../src/diagramChoices.js'

test('两种入口分别创建标准白板和电路图，半加器只属于电路图',()=>{
  assert.deepEqual(Object.values(diagramModes).map(m=>m.name),['电路图','白板'])
  const circuit=chooseDiagram('circuit',{},'halfAdder')
  assert.equal(circuit.suffix,'.logic.canvas')
  assert.equal(circuit.name,'半加器')
  const doc=diagramPayload(circuit).logicDoc
  assert.equal(doc.moyuLogicMode,'circuit')
  assert.equal(doc.nodes.length,6)
  const board=chooseDiagram('board',circuit)
  assert.equal(board.suffix,'.canvas')
  assert.equal(board.name,'白板')
  assert.equal(board.template,'blank')
  assert.deepEqual(newDiagram(board),{nodes:[],edges:[]})
  assert.deepEqual(diagramPayload(board),{diagramKind:'board',logicOnly:false,reference:false})
  assert.throws(()=>chooseDiagram('free'))
})

test('切换时保留自定义名称，清除之前的文件和引用',()=>{
  const file=chooseDiagram('board',{name:'例题',customName:true})
  file.source='图.canvas'
  file.reference=true
  const circuit=chooseDiagram('circuit',file)
  assert.equal(circuit.name,'例题')
  assert.equal(circuit.source,'')
  assert.equal(circuit.reference,false)
  assert.equal(diagramTitle('例题.logic.canvas'),'例题')
  assert.equal(diagramTitle('例题.CANVAS '),'例题')
  assert.equal(diagramTitle('.canvas'),'')
  assert.equal(diagramPayload(circuit).logicDoc.nodes.length,0)
})

test('按内容分组，引用旧版自由画布与白板均不生成替代图',()=>{
  const kinds={'旧图.canvas':'circuit','白板.logic.canvas':'board','自由图.logic.canvas':'free'}
  const paths=Object.keys(kinds)
  for(const source of paths){
    const mode=kinds[source]==='circuit'?'circuit':'board'
    const picker={...chooseDiagram(mode,{paths,kinds}),source,reference:true}
    assert.deepEqual(diagramPayload(picker),{diagramKind:kinds[source],logicOnly:kinds[source]!=='board',reference:true})
    assert.throws(()=>diagramPayload({...picker,mode:mode==='board'?'circuit':'board'}))
  }
})
