import test from 'node:test'
import assert from 'node:assert/strict'
import {align} from '../src/align.js'

const block = {id:'a',x:20,y:30,width:40,height:20}
const other = {id:'b',x:100,y:90,width:60,height:40}
const node = {id:'card',x:-200,y:400,width:400,height:300,moyuBlocks:[block,other]}
const move = (x,y,extra={},bypass=false) =>
  align({kind:'block',node,block,view:{k:1},x,y,...extra},[node],bypass)

test('snap edges on both axes and draw in canvas coordinates',()=>{
  const d=move(38,63)
  assert.deepEqual([d.x,d.y],[40,60])
  assert.deepEqual(d.guides,[{axis:'x',line:-100},{axis:'y',line:490}])
})
test('center on sibling or containing card',()=>{
  assert.equal(move(92,15).x,90)
  assert.equal(move(159,15).x,160)
})
test('corner resize, single edge resize and minimum size',()=>{
  const d=move(37,44,{resize:[1,1]})
  assert.deepEqual([d.x,d.y],[40,40])
  assert.equal(move(82,39,{resize:[0,1]}).guides.length,1)
  assert.equal(move(80,0,{resize:[-1,0]}).guides.length,0)
})
test('zoom, Option and self exclusion',()=>{
  assert.equal(move(37,0,{view:{k:2}}).x,37)
  assert.equal(move(37,0,{},true).x,37)
  assert.equal(move(2,2).guides.length,0)
})
