import test from 'node:test'
import assert from 'node:assert/strict'
import {questionArrow} from '../src/questionArrow.js'

const numbers=d=>d.split(/[MCLSZ ]+/).filter(Boolean).map(Number)
const edges={right:[1,0],left:[-1,0],top:[0,-1],bottom:[0,1]}
function parallel(x,y,[a,b]){
  assert.ok(x*a+y*b>0)
  assert.ok(Math.abs(x*b-y*a)<1e-8)
}

test('A free question arrow eases through the diagonal and stays straight along either axis',()=>{
  const start={x:0,y:0}
  const {path,head}=questionArrow(start,{x:150,y:82})
  const [,,x1,y1,x2,y2,x3,y3]=numbers(path)
  assert.ok(0<x1&&x1<x2&&x2<x3&&x3<150)
  assert.ok(0<y1&&y1<y2&&y2<y3&&y3<82)
  assert.ok(y1/x1<.2)
  assert.deepEqual(numbers(head).slice(0,2),[150,82])
  for(const axis of [0,1]){
    const end=axis?{x:-110,y:0}:{x:0,y:160}
    const coords=numbers(questionArrow(start,end).path)
    assert.ok(coords.every((value,i)=>i%2!==axis||value===0))
  }
})

test('All ports leave and enter at right angles, including back-facing and coincident axes',()=>{
  const start={x:10,y:-20}
  for(const end of [{x:220,y:-20},{x:10,y:80},{x:-43.5,y:13.25}]){
    for(const startEdge of Object.keys(edges))for(const endEdge of Object.keys(edges)){
      const {path,head}=questionArrow(start,end,{startEdge,endEdge})
      const points=numbers(path),[x,y,left,top,,,right,bottom]=numbers(head)
      assert.ok(points.every(Number.isFinite)&&numbers(head).every(Number.isFinite))
      assert.deepEqual(points.slice(0,2),[start.x,start.y])
      assert.deepEqual([x,y],[end.x,end.y])
      parallel(points[2]-start.x,points[3]-start.y,edges[startEdge])
      parallel(points.at(-4)-points.at(-2),points.at(-3)-points.at(-1),edges[endEdge])
      parallel((left+right)/2-x,(top+bottom)/2-y,edges[endEdge])
    }
  }
  const back=questionArrow(start,{x:-110,y:-20},{startEdge:'right',endEdge:'left'})
  assert.ok(numbers(back.path)[5]!==start.y)
})

test('Dart width is independent of reader zoom, contracts on short spans and vanishes at zero',()=>{
  const start={x:0,y:0}
  assert.deepEqual(questionArrow(start,start),{path:'',head:'',tailHead:''})
  const width=(span,scale)=>{
    const [,,a,b,,,c,d]=numbers(questionArrow(start,{x:span,y:0},{scale}).head)
    return Math.hypot(c-a,d-b)*scale
  }
  const normal=width(180,1)
  for(const k of [.5,1.4,2,3])assert.ok(Math.abs(width(180,k)-normal)<1e-8)
  assert.ok(width(7,1)<normal/2)
})

test('Changing direction preserves the same curve controls and both anchor coordinates',()=>{
  const start={x:16,y:25},end={x:180,y:92}
  for(const options of [{},{startEdge:'left',endEdge:'right'},{startEdge:'right',endEdge:'right'}]){
    const arrow=direction=>questionArrow(start,end,{...options,direction})
    const plain=arrow('none'),both=arrow('both'),forward=arrow('forward'),reverse=arrow('reverse')
    assert.equal(plain.head+plain.tailHead+forward.tailHead+reverse.head,'')
    assert.deepEqual(arrow(),forward)
    assert.deepEqual(arrow('unknown'),forward)
    assert.deepEqual(numbers(both.head).slice(0,2),[end.x,end.y])
    assert.deepEqual(numbers(both.tailHead).slice(0,2),[start.x,start.y])
    assert.equal(both.tailHead,reverse.tailHead)
    assert.equal(both.head,forward.head)
    assert.deepEqual(numbers(plain.path).slice(0,2),[start.x,start.y])
    assert.deepEqual(numbers(plain.path).slice(-2),[end.x,end.y])
    for(const result of [both,forward,reverse]){
      assert.deepEqual(numbers(result.path).slice(2,-2),numbers(plain.path).slice(2,-2))
    }
  }
})

test('Both darts follow their own tangent, including very short turns against a port',()=>{
  for(const span of [3,5,23,160]){
    for(const startEdge of [...Object.keys(edges),undefined])for(const endEdge of [...Object.keys(edges),undefined]){
      const {path,head,tailHead}=questionArrow({x:0,y:0},{x:span*.72,y:span*.69},{startEdge,endEdge,direction:'both'})
      const points=numbers(path)
      const check=(dart,[sx,sy],[cx,cy],edge)=>{
        const [x,y,lx,ly,,,rx,ry]=numbers(dart)
        const inward=[(lx+rx)/2-x,(ly+ry)/2-y]
        parallel(sx-x,sy-y,inward)
        parallel(cx-sx,cy-sy,inward)
        if(edge)parallel(...inward,edges[edge])
      }
      check(tailHead,points.slice(0,2),points.slice(2,4),startEdge)
      check(head,points.slice(-2),points.slice(-4,-2),endEdge)
    }
  }
})

test('A return arrow clears both frames when connecting their right edges',()=>{
  for(const [x1,x2] of [[30,120],[120,30],[80,80]]){
    const a=questionArrow({x:x1,y:20},{x:x2,y:68},{startEdge:'right',endEdge:'right'})
    const points=numbers(a.path)
    assert.ok(points[6]>Math.max(x1,x2)+20)
    assert.equal(points[7],44)
    assert.equal(points[4],points[6])
    assert.deepEqual(numbers(a.head).slice(0,2),[x2,68])
  }
})
