import test from 'node:test'
import assert from 'node:assert/strict'
import {placeMarkToolbar} from '../src/markToolbarPosition.js'

const area={left:300,top:48,right:1160,bottom:775}
const mark={left:390,top:180,right:546,bottom:210}
const arrow={left:546,top:195,right:633,bottom:319}
const overlap=(p,b)=>p.x+272>b.left&&p.x<b.right&&p.y+123>b.top&&p.y<b.bottom

test('样式栏避开文字框和相连的箭头，仍可直接点击另一条标注',()=>{
  const p=placeMarkToolbar(area,mark,272,123,[arrow])
  assert.ok(!overlap(p,arrow))
  assert.ok(!overlap(p,mark))
  assert.equal(placeMarkToolbar(area,mark,272,123).x,mark.right+18)
})
test('同侧多条连线围住短文字框时，可以放到标注外面',()=>{
  const all=[arrow,{left:385,right:550,top:60,bottom:163},{left:390,right:557,top:265,bottom:288}]
  const p=placeMarkToolbar(area,mark,272,123,all)
  assert.ok(!all.some(b=>overlap(p,b)))
})
test('分栏、窄画布和跨页箭头的样式栏限制在可见区',()=>{
  const small={...area,right:600,bottom:310}
  for(const target of [mark,small,{left:221,right:382,top:9,bottom:102}]){
    const p=placeMarkToolbar(small,target,272,123)
    assert.ok(p.x>=small.left&&p.x+272<=small.right)
    assert.ok(p.y>=small.top&&p.y+123<=small.bottom)
  }
  assert.equal(placeMarkToolbar(small,{...mark,bottom:35,top:12},272,123),null)
})
