import test from 'node:test'
import assert from 'node:assert/strict'
import {parseCanvas} from '../src/canvas.js'
import {canvasMarks,canvasExtents,markPoint,stretchMark,projectMark,updateMark} from '../src/canvasMarks.js'
import {applyMarkStyle,markStyle} from '../src/markStyle.js'
import {frameView} from '../src/boardGeometry.js'
import {fitNodes} from '../src/inlineViewport.js'

const question={id:'q',kind:'question',x1:-10,y1:20,x2:70,y2:80}
const underline={id:'u',kind:'underline',x1:80,y1:-40,x2:-90,y2:-40}
const board={nodes:[],edges:[],extra:{version:42}}

test('Undo history retains the original board, including unknown fields and future annotations',()=>{
  const other={id:'f',kind:'future',extra:true}
  const first={...board,frockMarks:[null,other]}
  const second=updateMark(first,null,question)
  const third=updateMark(second,null,underline)
  assert.deepEqual(canvasMarks(first),[])
  assert.deepEqual(canvasMarks(second),[question])
  assert.deepEqual(canvasMarks(parseCanvas(JSON.stringify(third))),[question,underline])
  const moved=updateMark(third,question,stretchMark(question,{x:-50,y:5},'start'))
  assert.deepEqual(canvasMarks(moved),[{...question,x1:-50,y1:5},underline])
  assert.deepEqual(canvasMarks(third),[question,underline])
  const removed=updateMark(moved,underline,null)
  assert.deepEqual(removed,{...board,frockMarks:[null,other,{...question,x1:-50,y1:5}]})
  assert.equal(removed.nodes,first.nodes)
  assert.equal(removed.edges,first.edges)
})

test('A canvas underline stays horizontal in either direction, including endpoint edits',()=>{
  assert.deepEqual(stretchMark(underline,{x:300,y:180}),{...underline,x2:300})
  assert.deepEqual(stretchMark(underline,{x:-210,y:-160},'start'),{...underline,x1:-210})
  assert.deepEqual(stretchMark(question,{x:300,y:180}),{...question,x2:300,y2:180})
})

test('Changing direction keeps canvas endpoints fixed and styles survive dragging, history and reopening',()=>{
  const original={...board,frockMarks:[question,underline]}
  const styled=applyMarkStyle(question,{stroke:'#ef6750',dashed:true,direction:'reverse'})
  const next=updateMark(original,question,styled)
  assert.deepEqual(styled,{...question,stroke:'#ef6750',dashed:true,direction:'reverse'})
  assert.equal(next.frockMarks[1],underline)
  const moved=updateMark(next,styled,stretchMark(styled,{x:175,y:63}))
  const styledUnderline=applyMarkStyle(underline,{stroke:'#128930',dashed:true,direction:'both'})
  const saved=updateMark(moved,underline,styledUnderline)
  const [q,u]=canvasMarks(parseCanvas(JSON.stringify(saved)))
  assert.deepEqual(q,{...styled,x2:175,y2:63})
  assert.deepEqual(u,{...underline,stroke:'#128930',dashed:true})
  assert.equal(next.frockMarks[0].x2,70)
  assert.deepEqual(markStyle(original.frockMarks[0]),{stroke:'#3574c5',dashed:false,direction:'forward'})
  assert.equal(applyMarkStyle(q,{direction:'reverse'}),q)
})

test('Screen coordinates account for independent Markdown zoom and canvas pan and zoom',()=>{
  const stage={clientWidth:640,clientHeight:360,
    getBoundingClientRect:()=>({left:100,top:50,width:960,height:540})}
  const view={x:120,y:10,k:2}
  const pos=markPoint(stage,view,{clientX:250,clientY:125})
  assert.deepEqual(pos,{x:question.x1,y:question.y1})
  assert.deepEqual(projectMark(question,view),{x1:100,y1:50,x2:260,y2:170})
  assert.deepEqual(projectMark(question,{x:20,y:100,k:.5}),{x1:15,y1:110,x2:55,y2:140})
})

test('Fit includes distant marks on empty and populated standalone and inline boards',()=>{
  const far={...question,x1:3540,y1:1820,x2:3670,y2:1710}
  for(const nodes of [[],[{x:10,y:10,width:100,height:50}]]){
    const items=canvasExtents({nodes,frockMarks:[far]})
    assert.equal(items.length,nodes.length+1)
    for(const view of [frameView(640,360,items),fitNodes(items,640,360)]){
      const line=projectMark(far,view)
      assert.ok(line.x1>0&&line.x2<640&&line.y2>0&&line.y1<360)
    }
  }
})

test('Invalid optional annotations cannot inject non-finite coordinates into the viewport',()=>{
  const broken=[false,{},null,{...question,y1:NaN},{...question,x1:Infinity},{...underline,y2:40}]
  assert.deepEqual(canvasMarks({frockMarks:42}),[])
  assert.deepEqual(canvasMarks({frockMarks:[...broken,question]}),[question])
  assert.deepEqual(canvasExtents({...board,frockMarks:broken}),[])
})
