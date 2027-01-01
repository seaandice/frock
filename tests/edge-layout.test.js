import test from 'node:test'
import assert from 'node:assert/strict'
import {layoutEdges} from '../src/edgeLayout.js'
import {connectionPath,edgePath,parseCanvas} from '../src/canvas.js'

const card=(id,x,y)=>({id,x,y,width:180,height:120,type:'text',text:id})
const link=(fromNode,toNode,props={})=>({id:fromNode+toNode,fromNode,toNode,...props})
const a=card('a',0,0),b=card('b',600,0),c=card('c',300,0)
const route=(ns,e)=>layoutEdges(ns,[e]).get(e.id)
test('自动、曲线和直角模式在对齐时直接连接，横竖都不鼓包',()=>{
  for(const moyuRoute of ['auto','curve','elbow']){
    const e=link('a','b',{moyuRoute})
    assert.equal(route([a,b],e).d,'M 180 60 L 600 60')
    const bottom=card('b',0,320)
    assert.equal(route([a,bottom],e).d,'M 90 120 L 90 320')
    assert.equal(edgePath(a,b,e).d,'M 180 60 L 600 60')
    assert.equal(connectionPath([0,0,1,0],[4,0,-1,0],moyuRoute).d,'M 0 0 L 4 0')
  }
})

test('自动走线保留卡片及其标题的间隙，靠近起点的障碍不漏检',()=>{
  for(const x of [188,200,212,300,399,410]){
    const obstacle=card('block',x,0)
    const path=route([a,b,obstacle],link('a','b'))
    assert.match(path.d,/Q/)
    for(const [[x1,y1],[x2,y2]] of path.segments){
      assert.ok(Math.max(x1,x2)<=x||Math.min(x1,x2)>=x+180||
        Math.max(y1,y2)<=-30||Math.min(y1,y2)>=120)
    }
    assert.ok(path.end[2]>0)
  }
})

test('手动弯折、直线、精确端点和方块起点优先，绘制不改动文档',()=>{
  const node={...a,moyuBlocks:[{id:'box',x:15,y:8,width:80,height:52}]}
  const e=link('a','b',{moyuFromBlock:'box',moyuFromOffset:0,fromSide:'right',moyuToOffset:1,toSide:'left',moyuBend:{x:7,y:89},moyuRoute:'curve'})
  const nodes=[node,b,c]
  const before=JSON.stringify({nodes,edges:[e]})
  const p=route(nodes,e)
  assert.deepEqual(p.start.slice(0,2),[95,8])
  assert.deepEqual(p.end.slice(0,2),[600,120])
  assert.equal(p.d,edgePath(node,b,e).d)
  assert.equal(route(nodes,link('a','b',{moyuRoute:'straight'})).d,'M 180 60 L 600 60')
  assert.equal(JSON.stringify({nodes,edges:[e]}),before)
})

test('多条分支顺序与目标一致，精确端口不漂移',()=>{
  const nodes=[a,b,card('up',600,-210),card('down',600,210)]
  const edges=[link('a','down'),link('a','b'),link('a','up')]
  const paths=layoutEdges(nodes,edges)
  assert.ok(paths.get('aup').start[1]<paths.get('ab').start[1])
  assert.ok(paths.get('ab').start[1]<paths.get('adown').start[1])
  assert.equal(paths.get('ab').start[1],60)
  const pinned=layoutEdges(nodes,[...edges.slice(0,2),{...edges[2],moyuFromOffset:.125}])
  assert.equal(pinned.get('aup').start[1],15)
})

test('分组不挡线，长标签在视图中缩略，保存再打开结果相同',()=>{
  const nodes=[a,b,{...c,type:'group',label:'分组'}]
  const edges=[link('a','b',{label:'此处是很长的备注文字，缩略显示但保留原来的完整标题'})]
  const paths=layoutEdges(nodes,edges)
  assert.equal(paths.get('ab').d,'M 180 60 L 600 60')
  assert.ok(paths.get('ab').label.text.endsWith('…'))
  const data=parseCanvas(JSON.stringify({nodes,edges}))
  assert.deepEqual(layoutEdges(data.nodes,data.edges),paths)
  assert.equal(data.edges[0].label,edges[0].label)
})

test('绕行经过已占用的分支时留出间隔',()=>{
  const nodes=[a,b,c,card('down',300,205),card('up',300,-205)]
  const edges=[link('a','b'),...['up','down','c'].flatMap(k=>[link('a',k),link(k,'b')])]
  const p=layoutEdges(nodes,edges).get('ab')
  const turns=p.segments.filter(([u,v])=>u[0]===v[0])
  assert.equal(turns.length,2)
  assert.ok(turns[0][0][0]>230&&turns[1][0][0]<550)
})
