import test from 'node:test'
import assert from 'node:assert/strict'
import {parseCanvas} from '../src/canvas.js'
import {makeLogicDoc} from '../src/logicModel.js'
import {appendLogic,fitLogic,placeNode,removeLogic,renameNode,freeRoles,nodeName,roleOf} from '../src/logicEdits.js'
import {attachCanvas,refreshInlineCanvas} from '../src/inlineSession.js'
import {readFileSync} from 'node:fs'

test('追加重复的图不会改原来的节点，也不会接到原来的信号线上',()=>{
  const doc=makeLogicDoc('halfAdder')
  const before=JSON.stringify(doc)
  const combined=appendLogic(doc,doc)
  assert.equal(parseCanvas(combined).nodes.length,12)
  assert.equal(JSON.stringify(doc),before)
  assert.deepEqual(combined.nodes.slice(0,6),doc.nodes)
  const right=Math.max(...doc.nodes.map(n=>n.x+n.width))
  assert.ok(combined.nodes.slice(6).every(n=>n.x>right))
  const added=new Set(combined.nodes.slice(6).map(n=>n.id))
  assert.ok(combined.edges.slice(6).every(e=>added.has(e.fromNode)&&added.has(e.toNode)))
  const edited=removeLogic(combined,{node:combined.nodes[0].id})
  assert.equal(edited.nodes.length,11)
  assert.equal(parseCanvas(edited).edges.length,10)
})

test('添加、改名和视口居中不破坏元数据，主工具栏留有空间',()=>{
  const doc=makeLogicDoc('halfAdder')
  const original={...doc.nodes[0],moyuTitle:'名称',text:'保留正文',custom:42}
  const changed=renameNode(original,'gate','模块')
  assert.equal(changed.text,'保留正文')
  assert.equal(changed.custom,42)
  assert.equal(changed.moyuTitle,'模块')
  assert.equal(original.x+original.width/2,changed.x+changed.width/2)
  const extra=placeNode(doc,'output','结果',{x:50.1,y:22.3})
  assert.equal(parseCanvas(extra).nodes.length,7)
  for(const [width,height] of [[1011,792],[445,430],[340,640]]){
    const {x,y,k}=fitLogic(doc.nodes,width,height)
    for(const n of doc.nodes){
      assert.ok(x+n.x*k>=16&&x+(n.x+n.width)*k<=width-16)
      assert.ok(y+n.y*k>=60&&y+(n.y+n.height)*k<=height-60)
    }
  }
})

test('同一文件的两处引用共享内容，保存期间的连续编辑都会落盘',async t=>{
  const window=new EventTarget()
  const requests=[]
  const original=globalThis.window
  globalThis.window=window
  t.after(()=>{if(original===undefined)delete globalThis.window;else globalThis.window=original})
  const bridge={postMessage:raw=>requests.push(JSON.parse(raw))}
  const doc=makeLogicDoc('halfAdder'),file={path:'/mock/logic.canvas',revision:'1'}
  const open=()=>attachCanvas({file,raw:JSON.stringify(doc)},bridge,'logic.canvas',()=>{})
  const session=open()
  assert.equal(open(),session)
  const first=removeLogic(session.doc,{edge:doc.edges[0].id})
  const second=removeLogic(first,{edge:doc.edges[1].id})
  session.change(first)
  session.change(second)
  const waiting=session.flush()
  refreshInlineCanvas({...file,revision:'2'},doc)
  assert.equal(session.doc,second)
  function finish(index){
    const {requestId,action}=requests[index]
    window.dispatchEvent(new CustomEvent('canvas-result',{detail:{requestId,action,file:{...file,revision:String(index+2)}}}))
  }
  finish(0)
  await new Promise(r=>setTimeout(r,0))
  assert.equal(requests[1].revision,'2')
  assert.equal(JSON.parse(requests[1].raw).edges.length,4)
  finish(1)
  assert.equal(await waiting,true)
  assert.equal(session.dirty,false)
  refreshInlineCanvas({...file,revision:'4'},doc)
  assert.equal(session.doc,doc)
  assert.equal(session.file.revision,'4')
  session.listeners.clear()
  session.notify()
})

test('独立白板保存后同步卡片和连线到两处引用并清空旧历史，不回写文件',t=>{
  const file={path:'/mock/白板/练习.md/笔记.canvas',revision:'1'}
  const first={nodes:[],edges:[]}
  const views=[]
  const open=label=>attachCanvas({file,raw:first},null,'白板/练习.md/笔记.canvas',()=>views.push(label))
  const session=open('原文')
  assert.equal(open('分栏'),session)
  t.after(()=>{session.listeners.clear();session.notify()})
  session.past.push(first)
  session.future.push(first)
  const saved={nodes:[
    {id:'a',type:'text',text:'提出问题',x:0,y:0,width:220,height:120},
    {id:'b',type:'text',text:'验证想法',x:350,y:0,width:220,height:120},
  ],edges:[{id:'e',fromNode:'a',toNode:'b',label:'实验'}]}
  refreshInlineCanvas({...file,revision:'2'},saved)
  assert.equal(session.doc,saved)
  assert.deepEqual(views,['原文','分栏'])
  assert.equal(session.file.revision,'2')
  assert.deepEqual(session.past,[])
  assert.deepEqual(session.future,[])
  assert.ok(!session.dirty&&!session.saving)
})

test('独立保存不能替换其他文件、不同类型或有待保存和冲突的内嵌画布',t=>{
  const file={path:'/mock/保护.canvas',revision:'1'}
  const next={...file,revision:'2'}
  const board={nodes:[],edges:[]}
  const free=makeLogicDoc('flow','free'),circuit=makeLogicDoc('halfAdder')
  const session=attachCanvas({file,raw:board},null,'保护.canvas',()=>assert.fail('不应通知重绘'))
  t.after(()=>{session.listeners.clear();session.notify()})
  for(const candidate of [null,{},file.path,{path:file.path},...['',' ',null,42,'/另一个项目/保护.canvas'].map(path=>({...next,path}))]){
    refreshInlineCanvas(candidate,board)
  }
  for(const source of [null,{},free,circuit])refreshInlineCanvas(next,source)
  for(const flag of ['dirty','saving','error','copy']){
    session[flag]=true
    refreshInlineCanvas(next,board)
    delete session[flag]
  }
  session.doc=free
  refreshInlineCanvas(next,board)
  refreshInlineCanvas(next,circuit)
  assert.equal(session.doc,free)
  assert.equal(session.file,file)
})

test('示例项目的 Markdown 直接指向白板目录中的半加器文件',()=>{
  const root=new URL('../examples/自由逻辑图/',import.meta.url)
  const md=readFileSync(new URL('半加器.md',root),'utf8')
  const path=md.match(/```canvas\n([^\n]+)\n```/)[1]
  assert.equal(path,'白板/半加器.md/半加器.logic.canvas')
  const graph=parseCanvas(readFileSync(new URL(path,root),'utf8'))
  assert.equal(graph.moyuDiagram,'logic')
  assert.equal(graph.nodes.length,6)
  assert.equal(graph.edges.length,6)
})

test('自由画布编辑、改类型与追加保留原文档模式和原有内容',()=>{
  const source=makeLogicDoc('flow','free')
  const target={...makeLogicDoc('blank','free'),custom:{owner:'复盘'}}
  const first=appendLogic(target,source)
  const more=appendLogic(first,source)
  assert.equal(more.moyuLogicMode,'free')
  assert.deepEqual(more.custom,target.custom)
  assert.equal(parseCanvas(more).nodes.length,source.nodes.length*2)
  assert.deepEqual(more.nodes.slice(0,first.nodes.length),first.nodes)
  const extra=placeNode(first,'step','新想法',{x:-500,y:80}).nodes.at(-1)
  const updated=renameNode(extra,'decision','需要复习吗')
  assert.equal(roleOf(updated),'decision')
  assert.equal(nodeName(updated),'需要复习吗')
  assert.equal(nodeName({...updated,text:''}),freeRoles.decision)
  assert.equal(extra.x+extra.width/2,updated.x+updated.width/2)
  assert.equal(extra.y+extra.height/2,updated.y+updated.height/2)
  assert.throws(()=>appendLogic(target,makeLogicDoc('halfAdder')))
  assert.throws(()=>appendLogic(makeLogicDoc(),source))
})
