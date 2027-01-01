import test from 'node:test'
import assert from 'node:assert/strict'
import {calloutPath} from '../src/calloutArrows.js'

const row=(x,y,w=56,h=20)=>({left:x,top:y,right:x+w,bottom:y+h})
const coords=d=>Array.from(d.matchAll(/(-?[\d.]+),(-?[\d.]+)/g),m=>({x:+m[1],y:+m[2]}))

test('wrapped highlights start on the final row and land on the near edge of the note',()=>{
  const source=[row(4,10,400),row(4,40,48)],note=row(190,96,220,54)
  const points=coords(calloutPath(source,[note],true,410,10))
  assert.equal(points[0].x,28)
  assert.ok(points[0].y>source.at(-1).bottom)
  const tip=points.at(-2)
  assert.ok(tip.x>note.left&&tip.x<note.right&&tip.y<note.top)
  assert.ok(points.at(-1).y<tip.y)
  assert.ok(points.every(p=>p.x>0&&p.x<410&&p.y<note.top))
})

test('same-line links leave intervening words clear and keep the destination arrowhead when reversed',()=>{
  const first=row(26,18),last=row(275,18)
  for(const [a,b] of [[first,last],[last,first]]){
    const points=coords(calloutPath([a],[b],false,400,12))
    assert.equal(points.at(-2).x,(b.left+b.right)/2)
    assert.ok(points.every(p=>p.y<18))
  }
})

test('distant linked passages route to the nearer page margin in both directions',()=>{
  for(const x of [14,312]){
    const a=row(x,10),b=row(x,280)
    for(const [start,end] of [[a,b],[b,a]]){
      const points=coords(calloutPath([start],[end],false,400,12))
      assert.ok(points.some(p=>x<200?p.x<0:p.x>400))
      assert.ok(points.every(p=>p.x>=-12&&p.x<=412))
      const tip=points.at(-2)
      assert.ok(start===a?tip.y<end.top:tip.y>end.bottom)
    }
  }
})

test('missing virtualized endpoints draw nothing',()=>{
  assert.equal(calloutPath([row(30,40)],[],true,500,12),'')
  assert.equal(calloutPath([],[row(100,200)],false,500,12),'')
})
