import test from 'node:test'
import assert from 'node:assert/strict'
import {alignFrame,bounds,corner,dockPoint,nearestBorder} from '../src/textFrames.js'

const rect={left:20,top:30,right:140,bottom:90}
const frames=new Map([['f',rect]])

test('边框吸附只命中附近的边，缩放不影响屏幕容差',()=>{
  assert.equal(nearestBorder({x:72,y:55},frames),null)
  assert.equal(nearestBorder({x:145,y:60},frames,2),null)
  const dock=nearestBorder({x:144,y:60},frames,2)
  assert.deepEqual(dock,{id:'f',edge:'right',t:.5})
  assert.deepEqual(dockPoint({left:40,right:200,top:-100,bottom:50},dock),{x:200,y:-25})
  for(const [edge,x,y] of [['top',60,29],['bottom',80,88],['left',18,60]]){
    assert.equal(nearestBorder({x,y},frames).edge,edge)
  }
  assert.equal(nearestBorder({x:-8,y:30},frames),null)
})
test('重叠框选择最近的边，端点避开圆角',()=>{
  const nearby=new Map([...frames,['g',{...rect,left:26}]])
  assert.equal(nearestBorder({x:25,y:56},nearby).id,'g')
  assert.deepEqual(dockPoint(rect,{edge:'top',t:0}),{x:26,y:30})
  assert.deepEqual(dockPoint(rect,{edge:'left',t:1}),{x:20,y:84})
})
test('平移同时对齐两个轴，尺寸保持不变，可绕过对齐',()=>{
  const box={left:33,top:0,right:83,bottom:24}
  const start={x:55,y:22},end={x:40,y:50}
  const result=alignFrame(start,end,box,frames)
  assert.deepEqual(result.box,{left:20,top:30,right:70,bottom:54})
  assert.equal(result.guides.length,2)
  assert.deepEqual(alignFrame(start,end,box,null).box,{left:18,top:28,right:68,bottom:52})
})
test('反拖、中心线、缩放和固定角',()=>{
  const a={x:257,y:196},b={x:84,y:62}
  const result=alignFrame(a,b,null,frames)
  assert.deepEqual(corner(result.box,'nw'),{x:80,y:60})
  assert.deepEqual(corner(result.box,'se'),a)
  assert.equal(alignFrame(a,b,null,frames,2).box.left,b.x)
  assert.deepEqual(alignFrame(a,b,null,null).box,bounds(b,a))
})
