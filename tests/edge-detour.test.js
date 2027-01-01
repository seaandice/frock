import test from 'node:test'
import assert from 'node:assert/strict'
import {detour} from '../src/edgeDetour.js'

const box=(left,top,right,bottom)=>({left,top,right,bottom})
const obstacle=box(10,-10,50,20)

function checkPath(start,end,rects,tracks){
  const path=detour(start,end,rects,tracks)
  assert.ok(path)
  assert.deepEqual(path[0],start)
  assert.deepEqual(path.at(-1),end)
  let previous
  for(let i=1;i<path.length;i++){
    const [x,y]=path[i-1],[u,v]=path[i]
    assert.notEqual(x===u,y===v)
    assert.notEqual(x===u,previous)
    previous=x===u
    for(const r of rects){
      assert.ok(Math.max(x,u)<=r.left || Math.min(x,u)>=r.right ||
        Math.max(y,v)<=r.top || Math.min(y,v)>=r.bottom)
    }
  }
  return path
}

test('follows obstacle boundaries and collapses redundant points',()=>{
  assert.deepEqual(checkPath([0,0],[60,0],[obstacle]),[[0,0],[0,-10],[60,-10],[60,0]])
  assert.deepEqual(checkPath([60,20],[0,20],[obstacle]),[[60,20],[0,20]])
  assert.deepEqual(checkPath([10,0],[10,0],[obstacle]),[[10,0]])
})

test('finds an orthogonal route around overlapping obstacles in either direction',()=>{
  const rects=[box(-60,-40,30,20),box(-10,-50,50,0),box(70,-10,80,40)]
  const p=[10.25,35.5],q=[-30,-72.75]
  checkPath(p,q,rects)
  checkPath(q,p,rects)
})

test('rejects endpoints inside an obstacle and a sealed enclosure',()=>{
  assert.equal(detour([0,0],[30,0],[obstacle]),null)
  const ring=[box(-5,-5,5,-3),box(-5,3,5,5),box(-5,-5,-3,5),box(3,-5,5,5)]
  assert.equal(detour([0,0],[20,0],ring),null)
})

test('avoids occupied lanes and chooses a slightly longer route to skip a crossing',()=>{
  const parallel=checkPath([0,0],[60,0],[],[[[60,0],[0,0]]])
  assert.equal(parallel.length,4)
  assert.notEqual(parallel[1][1],0)
  const crossing=checkPath([0,0],[60,0],[obstacle],[[[35,-20],[35,10]]])
  assert.equal(crossing[1][1],20)
  const unavoidable=checkPath([0,0],[60,0],[],[[[35,-1000],[35,1000]]])
  assert.equal(unavoidable.length,2)
})

test('keeps checking all obstacles after the lane budget is reached',()=>{
  const rects=Array.from({length:100},(_,i)=>box(i*3+1,-i-10,i*3+2,i+10))
  checkPath([-10,0],[310,0],rects)
})
