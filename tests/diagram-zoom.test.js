import test from 'node:test'
import assert from 'node:assert/strict'
import {diagramCenter,diagramLevels,diagramWidth,restoreDiagramCenter,savedDiagramZoom} from '../src/diagramZoom.js'

test('每个 Mermaid 预览按各自的序号恢复比例，缺失或异常的阅读记录恢复 100%',()=>{
  const settings=JSON.parse('{"0":150,"1":75,"2":99999,"3":"125","4":null}')
  assert.equal(savedDiagramZoom(settings,0),150)
  assert.equal(savedDiagramZoom(settings,1),75)
  for(const i of [2,3,4,5])assert.equal(savedDiagramZoom(settings,i),100)
  assert.equal(savedDiagramZoom(undefined),100)
  assert.equal(diagramLevels[0],25)
  assert.equal(diagramLevels.at(-1),800)
  assert.ok(diagramLevels.includes(100))
  for(let i=1;i<diagramLevels.length;i++)assert.ok(diagramLevels[i]>diagramLevels[i-1])
})

test('图表按默认预览宽度缩放，同时兼容短图、宽图和无固有宽度的图',()=>{
  assert.equal(diagramWidth(320,100),'min(100%, 320px)')
  assert.equal(diagramWidth(320,125),'min(125%, 400px)')
  assert.equal(diagramWidth(3000,50),'min(50%, 1500px)')
  assert.equal(diagramWidth(undefined,150),'150%')
})

test('双向滚动后放大、缩小，视口中心仍对准同一个节点',()=>{
  const body={clientWidth:600,clientHeight:320,scrollLeft:466,scrollTop:56}
  const image={offsetLeft:16,offsetTop:16,offsetWidth:1000,offsetHeight:800}
  const center=diagramCenter(body,image)
  assert.deepEqual(center,{x:.75,y:.25})
  const enlarged={...image,offsetWidth:2000,offsetHeight:1600}
  restoreDiagramCenter(body,enlarged,center)
  assert.equal(body.scrollLeft,1216)
  assert.equal(body.scrollTop,256)
  restoreDiagramCenter(body,image,diagramCenter(body,enlarged))
  assert.equal(body.scrollLeft,466)
  assert.equal(body.scrollTop,56)
})

test('小图首次放大到超过可见区域时保持居中，隐藏状态不产生无效坐标',()=>{
  const body={clientWidth:600,clientHeight:192,scrollLeft:0,scrollTop:0}
  const image={offsetLeft:150,offsetTop:16,offsetWidth:300,offsetHeight:160}
  assert.deepEqual(diagramCenter(body,image),{x:.5,y:.5})
  assert.equal(diagramCenter(body,{...image,offsetWidth:0}),null)
  restoreDiagramCenter(body,null,null)
  assert.equal(body.scrollLeft,0)
})
