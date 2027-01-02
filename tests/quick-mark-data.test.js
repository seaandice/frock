import test from 'node:test'
import assert from 'node:assert/strict'
import {EditorState} from '@codemirror/state'
import {history,undo,redo} from '@codemirror/commands'
import {calloutHistory,calloutItems,updateCallouts} from '../src/calloutState.js'
import {applyMarkStyle} from '../src/markStyle.js'
import {readCallouts,writeCallouts,mapCallouts,overlapsCallout,isPointMark} from '../src/calloutData.js'

const body='🙂输入信号\n\n判断结果'
const stroke='#3574c5'
const line={
  id:'line',kind:'question',stroke,
  start:{pos:2,side:1,dx:-7.25,dy:3.5},end:{pos:body.length,side:-1,dx:110,dy:-85}
}
const mark={id:'u',from:2,to:6,kind:'underline',stroke,fill:'#eaf3ff',text:'',align:'right'}
const note={...mark,id:'wave',kind:'wave',from:8,to:10,text:'说明'}
const frame={...line,id:'frame',kind:'textFrame',end:{...line.end,pos:6},fitText:true}
const freeFrame={...line,id:'free',kind:'textFrame'}
const linked={...line,start:{...line.start,dock:{id:frame.id,edge:'right',t:.25}},
  end:{...line.end,dock:{id:freeFrame.id,edge:'bottom',t:1}}}

test('修改样式可以撤销，正文变动和保存重开后仍保留双端吸附、方向和文字框贴合',()=>{
  const original=[frame,linked,freeFrame]
  const view={
    dom:{isConnected:true},
    state:EditorState.create({doc:body,extensions:[history(),calloutHistory(original)]}),
    dispatch(tr){view.state=tr.state||view.state.update(tr).state},
    items(){return view.state.field(calloutItems)}
  }
  const styledFrame=applyMarkStyle(frame,{stroke:'#ee3344',dashed:true})
  for(const direction of ['reverse','both','none']){
    const arrow=applyMarkStyle(linked,{direction,stroke:'#9e57ef',dashed:true})
    const items=[styledFrame,arrow,freeFrame]
    assert.equal(arrow.start,linked.start)
    assert.equal(arrow.end,linked.end)
    const saved=writeCallouts(body,items)
    assert.deepEqual(readCallouts(saved).items,items)
    assert.equal(writeCallouts(body,readCallouts(saved).items,saved),saved)
  }
  const arrow=applyMarkStyle(linked,{direction:'reverse',stroke:'#9e57ef',dashed:true})
  const items=[styledFrame,arrow,freeFrame]
  updateCallouts(view,items)
  assert.ok(undo(view))
  assert.deepEqual(view.items(),original)
  assert.ok(redo(view))
  assert.deepEqual(view.items(),items)
  view.dispatch({changes:{from:0,insert:'新'}})
  const saved=writeCallouts('新'+body,view.items())
  const moved=readCallouts(saved).items
  assert.deepEqual(moved,readCallouts('新'+writeCallouts(body,items)).items)
  const shift=item=>({...item,start:{...item.start,pos:item.start.pos+1},end:{...item.end,pos:item.end.pos+1}})
  assert.deepEqual(moved,items.map(shift))
})

test('损坏的可选样式只回退相应样式，正文、端点与吸附保留',()=>{
  const items=[linked,frame,freeFrame]
  const raw=writeCallouts(body,items)
  const bad=raw.replace('"kind":"question"','"kind":"question","dashed":"true","direction":"url(#a)"')
    .replace('"kind":"textFrame"','"kind":"textFrame","direction":"reverse","dashed":1')
  assert.deepEqual(readCallouts(bad),{body,items})
  assert.equal(writeCallouts(body,readCallouts(bad).items,bad),raw)
})

test('文字框与自由框可同时吸附箭头，不占用正文下划线或普通批注的选区',()=>{
  const items=[linked,mark,frame,note,freeFrame]
  const saved=writeCallouts(body,items,body.replaceAll('\n','\r\n'))
  assert.deepEqual(readCallouts(saved),{body,items})
  assert.deepEqual(items.filter(isPointMark),[linked,frame,freeFrame])
  assert.equal(overlapsCallout([linked,frame,freeFrame],mark),false)
  assert.equal(overlapsCallout(items,mark),true)
  assert.equal(writeCallouts(body,items,saved),saved)
  for(const edge of ['left','top','right','bottom']){
    const arrow={...line,start:{...line.start,dock:{id:frame.id,edge,t:0}}}
    assert.deepEqual(readCallouts(writeCallouts(body,[frame,arrow])).items,[frame,arrow])
  }
})

test('丢失框或吸附信息损坏时，只移除出错端点的吸附，保留另一端和原文坐标',()=>{
  const raw=writeCallouts(body,[linked,mark,frame,freeFrame])
  const startFree={...linked,start:line.start}
  const key=JSON.stringify(linked.start.dock)
  assert.ok(raw.includes(key))
  for(const bad of [null,{},'invalid',{id:mark.id,edge:'left',t:.3},
    {id:line.id,edge:'bottom',t:.1},{id:'missing',edge:'right',t:.1},
    {id:frame.id,edge:'center',t:.5},...[1.01,-.1,null,'0.2'].map(t=>({id:frame.id,edge:'top',t}))]){
    assert.deepEqual(readCallouts(raw.replace(key,JSON.stringify(bad))),
      {body,items:[startFree,mark,frame,freeFrame]})
  }
  const noFrame=writeCallouts(body,[linked,freeFrame])
  assert.ok(!noFrame.includes(key))
  assert.deepEqual(readCallouts(noFrame).items,[startFree,freeFrame])
  assert.deepEqual(readCallouts(writeCallouts(body,[linked])).items,[line])
  const invalid=raw.replace('"fitText":true','"fitText":"true"')
  assert.ok(!('fitText' in readCallouts(invalid).items[2]))
  const damaged=raw.replace('"pos":6','"pos":-1')
  assert.deepEqual(readCallouts(damaged),{body:damaged,items:[]})
})

test('增删正文、外部编辑和撤销重做不会断开文字框与箭头的双端吸附',()=>{
  const items=[linked,frame,freeFrame]
  const prefix='第一章\n'
  const expected=items.map(item=>({...item,start:{...item.start,pos:item.start.pos+prefix.length},
    end:{...item.end,pos:item.end.pos+prefix.length}}))
  assert.deepEqual(readCallouts(prefix+writeCallouts(body,items)).items,expected)
  const view={
    dom:{isConnected:true},
    state:EditorState.create({doc:body,extensions:[history(),calloutHistory([])]}),
    dispatch(tr){view.state=tr.state||view.state.update(tr).state},
    items(){return view.state.field(calloutItems)}
  }
  updateCallouts(view,items)
  view.dispatch({changes:{from:0,insert:prefix}})
  assert.deepEqual(view.items(),expected)
  assert.ok(undo(view))
  assert.deepEqual(view.items(),items)
  view.dispatch({changes:{from:2,to:6},userEvent:'delete.selection'})
  const [arrow,detached]=view.items()
  assert.deepEqual(arrow.start.dock,linked.start.dock)
  assert.deepEqual(arrow.end.dock,linked.end.dock)
  assert.equal(detached.start.pos,detached.end.pos)
  assert.equal(detached.kind,'textFrame')
  assert.ok(!('fitText' in detached))
  assert.deepEqual(readCallouts(writeCallouts(view.state.doc.toString(),view.items())).items,view.items())
  assert.ok(undo(view))
  assert.deepEqual(view.items(),items)
  assert.ok(redo(view))
  assert.deepEqual(view.items()[1],detached)
})

test('提升整段为标题时文字框仍跟随原词，删除后不吸附到其他段落的同名词',()=>{
  const doc='前 输入信号 后\n输入信号'
  function replaceLine(insert){
    const tr=EditorState.create({doc}).update({changes:{from:0,to:doc.indexOf('\n'),insert}})
    return mapCallouts([frame],tr.changes,tr.newDoc,tr.startState.doc)[0]
  }
  assert.deepEqual(replaceLine('## 前 输入信号 后'),
    {...frame,start:{...frame.start,pos:5},end:{...frame.end,pos:9}})
  assert.ok(!replaceLine('新标题').fitText)
  assert.ok(!replaceLine('输入信号和输入信号').fitText)
})

test('问题连线和文字下划线共存，兼容旧批注、中文、表情和原文件换行',()=>{
  const items=[line,mark,note],raw=body.replaceAll('\n','\r\n')
  const annotated=writeCallouts(body,items,raw)
  assert.ok(annotated.startsWith(raw))
  const restored=readCallouts(annotated)
  assert.deepEqual(restored,{body,items})
  assert.equal(writeCallouts(body,restored.items,annotated),annotated)
  assert.equal(writeCallouts(body,[],annotated),raw)
  assert.equal(overlapsCallout([line],mark),false)
  assert.equal(overlapsCallout(items,mark),true)
  const empty={...line,start:{...line.start,pos:0},end:{...line.end,pos:0}}
  assert.deepEqual(readCallouts(writeCallouts('',[empty])),{body:'',items:[empty]})
})

test('拒绝损坏的端点、非法样式、重名和错误的下划线数据，原文完整保留',()=>{
  const annotated=writeCallouts(body,[line,mark])
  for(const sample of [
    annotated.replace('"pos":2','"pos":-1'),
    annotated.replace('"pos":2','"pos":3.5'),
    annotated.replace('"pos":2','"pos":100000'),
    annotated.replace('"side":1','"side":0'),
    annotated.replace('"dx":-7.25','"dx":1e999'),
    annotated.replace('"dy":3.5','"dy":null'),
    annotated.replace(stroke,'url(foo)'),
    annotated.replace('"id":"u"','"id":"line"'),
    annotated.replace('"text":""','"text":"extra"'),
    writeCallouts(body,[{...mark,target:{from:8,to:10}}])
  ])assert.deepEqual(readCallouts(sample),{body:sample,items:[]})
})

test('自由线跟踪外部插入的文字，无法定位时仍可删除且不超出文档',()=>{
  const raw=writeCallouts(body,[line])
  const prefix='新增标题\n'
  const [shifted]=readCallouts(prefix+raw).items
  assert.deepEqual(shifted,{...line,start:{...line.start,pos:2+prefix.length},end:{...line.end,pos:body.length+prefix.length}})
  const [moved]=readCallouts(raw.replace(body,'新')).items
  assert.equal(moved.start.pos,1)
  assert.equal(moved.end.pos,1)
  assert.equal(moved.orphan,undefined)
})

test('空行和正文插入按端点方向分别移动，去掉临时空行恢复原位置',()=>{
  const tr=EditorState.create({doc:body}).update({changes:[
    {from:2,insert:'\n\n'},{from:body.length,insert:'\n'}
  ]})
  const moved=mapCallouts([line,mark],tr.changes,tr.newDoc,tr.startState.doc)
  assert.deepEqual(moved[0],{...line,start:{...line.start,pos:4},end:{...line.end,pos:body.length+2}})
  assert.deepEqual(moved[1],{...mark,from:4,to:8})
  assert.deepEqual(mapCallouts(moved,tr.changes.invert(tr.startState.doc),tr.startState.doc,tr.newDoc),[line,mark])
})

test('问题连线与下划线支持添加、删除和修改正文后的撤销重做',()=>{
  const view={
    dom:{isConnected:true},
    state:EditorState.create({doc:body,extensions:[history(),calloutHistory([])]}),
    dispatch(tr){view.state=tr.state||view.state.update(tr).state},
    items(){return view.state.field(calloutItems)}
  }
  updateCallouts(view,[line])
  updateCallouts(view,[line,mark])
  view.dispatch({changes:{from:2,to:6},userEvent:'delete.selection'})
  assert.deepEqual(view.items(),[{...line,end:{...line.end,pos:body.length-4}}])
  assert.ok(undo(view))
  assert.deepEqual(view.items(),[line,mark])
  assert.ok(undo(view))
  assert.deepEqual(view.items(),[line])
  assert.ok(redo(view))
  assert.deepEqual(view.items(),[line,mark])
  updateCallouts(view,[])
  assert.ok(undo(view))
  assert.deepEqual(view.items(),[line,mark])
})
