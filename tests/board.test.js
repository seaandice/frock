import test from 'node:test'
import assert from 'node:assert/strict'
import {
  MIN_SCALE,MAX_SCALE,zoomFrom,gridStep,boundsOf,frameView,marqueeBounds,freeCardPosition,
  intersecting,movingIds,selectionFor,copySelection,arrange,mapProjection,mapCenter
} from '../src/boardGeometry.js'
import {localPointer,zoomAt,fitNodes,enclosedNodes,moveNodes} from '../src/inlineViewport.js'
import {parseCanvas} from '../src/canvas.js'

const card=(id,x,y,width=40,height=30)=>({id,type:'text',text:id,x,y,width,height})
const group={id:'frame',type:'group',x:-80,y:-40,width:240,height:160}
const a={...card('a',-80,-40),moyuBlocks:[{id:'square',x:4,y:5,text:'笔记'}]}
const b={...card('b',120,90),moyuMarkdownLinks:[{path:'研究记录/一.md'}]}
const outside=card('outside',145,100)
const nodes=[group,a,b,outside]
test('从工具栏连续插入卡片时保留标题间距，分组内仍然可以插入',()=>{
  const seed=card('seed',0,0,240,164)
  const placed=[group]
  assert.deepEqual(freeCardPosition(placed,seed),{x:0,y:0})
  for(let i=0;i<16;i++){
    const next={...seed,...freeCardPosition(placed,seed),id:String(i)}
    for(const n of placed.slice(1))assert.ok(Math.abs(n.x-next.x)>=272||Math.abs(n.y-next.y)>=218)
    placed.push(next)
  }
})
const inside={id:'ab',fromNode:'a',toNode:'b',moyuFromBlock:'square',moyuRoute:'curve',moyuBend:{x:10,y:-15}}
const doc={nodes,edges:[inside,{id:'bc',fromNode:'b',toNode:'outside'}],version:7}
const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-8,`${actual} != ${expected}`)
function sameAnchor(before,after,x,y){
  near((x-before.x)/before.k,(x-after.x)/after.k)
  near((y-before.y)/before.k,(y-after.y)/after.k)
}

test('白板按鼠标位置缩放，达到倍率上下限仍保持锚点',()=>{
  const view={x:-53.25,y:87,k:.8}
  for(const [requested,expected] of [[.001,MIN_SCALE],[1.75,1.75],[100,MAX_SCALE]]){
    const next=zoomFrom(view,requested,125,301)
    assert.equal(next.k,expected)
    sameAnchor(view,next,125,301)
  }
  for(let k=MIN_SCALE;k<=MAX_SCALE;k*=1.1)assert.ok(gridStep(k)>16&&gridStep(k)<35)
})

test('适应窗口包含负坐标和标题留白，聚焦单张卡片可放大',()=>{
  assert.deepEqual(boundsOf(nodes),{x:-80,y:-40,width:265,height:170})
  const view=frameView(720,440,nodes)
  for(const item of nodes){
    assert.ok(view.x+item.x*view.k>=0&&view.x+(item.x+item.width)*view.k<=720)
    assert.ok(view.y+(item.y-34)*view.k>=76&&view.y+(item.y+item.height)*view.k<=440-72)
  }
  assert.ok(frameView(720,440,[a],true).k>frameView(720,440,[a]).k)
  assert.equal(frameView(720,440,[]).k,1)
})

test('反向框选覆盖普通卡片即可，分组须完整包含，仅接触边界不选中',()=>{
  const box=marqueeBounds({start:{x:160,y:120},x:-210,y:-150})
  assert.deepEqual(box,{x:-50,y:-30,width:210,height:150})
  assert.deepEqual(intersecting([...nodes,card('touch',160,100)],box),['a','b','outside'])
  assert.deepEqual(intersecting(nodes,group),['frame','a','b','outside'])
  assert.equal(selectionFor([]),null)
  assert.deepEqual(selectionFor(['a','a']),{type:'node',id:'a'})
  assert.deepEqual(selectionFor(['a','b','a']),{type:'many',ids:['a','b']})
})

test('分组仅带动完整包含的子节点，显式多选与分组子集去重',()=>{
  assert.deepEqual(movingIds(nodes,['frame','b']),new Set(['frame','a','b']))
  assert.deepEqual(movingIds(nodes,['a']),new Set(['a']))
  assert.deepEqual(movingIds(nodes,['frame','outside']),new Set(nodes.map(n=>n.id)))
})

test('复制分组重建内部连线的双端 ID，不复制跨选区连线，保留方块、文档链接和连线路径',()=>{
  const original=structuredClone(doc)
  const {doc:copy,selected}=copySelection(doc,new Set(['frame']),25)
  assert.deepEqual(doc,original)
  assert.equal(copy.version,7)
  assert.equal(copy.nodes.length,7)
  assert.equal(copy.edges.length,3)
  assert.equal(new Set(copy.nodes.map(n=>n.id)).size,7)
  assert.equal(new Set(copy.edges.map(e=>e.id)).size,3)
  const [frame,first,second]=copy.nodes.slice(nodes.length)
  assert.deepEqual(selected,{type:'node',id:frame.id})
  for(const [old,next] of [[group,frame],[a,first],[b,second]]){
    assert.deepEqual(next,{...old,id:next.id,x:old.x+25,y:old.y+25})
  }
  assert.deepEqual(copy.edges[2],{...inside,id:copy.edges[2].id,fromNode:first.id,toNode:second.id})
  assert.doesNotThrow(()=>parseCanvas(JSON.stringify(copy)))
})

test('对齐、分布和网格不改变文档顺序或未选项，混有分组时跳过布局',()=>{
  const items=[card('right',60,10,80,65),a,card('mid',-10,5),outside]
  const original=structuredClone(items)
  const ids=new Set(['right','a','mid'])
  const layout=action=>{
    const result=arrange(items,ids,action)
    assert.deepEqual(result.map(n=>n.id),items.map(n=>n.id))
    assert.deepEqual(result[3],outside)
    assert.deepEqual(result[1].moyuBlocks,a.moyuBlocks)
    return result.slice(0,3).map(n=>[n.x,n.y])
  }
  assert.deepEqual(layout('left'),[[-80,10],[-80,-40],[-80,5]])
  assert.deepEqual(layout('top'),[[60,-40],[-80,-40],[-10,-40]])
  assert.deepEqual(layout('row'),[[64,10],[-80,-40],[-8,5]])
  assert.deepEqual(layout('column'),[[60,132],[-80,-40],[-10,46]])
  assert.deepEqual(layout('grid'),[[-80,66],[-80,-40],[52,-40]])
  assert.deepEqual(items,original)
  assert.equal(arrange(nodes,new Set(['frame','a']),'grid'),nodes)
  assert.equal(arrange(nodes,new Set(['b']),'left'),nodes)
})

test('导航图纳入远处卡片及当前视口，点击定位可逆且不改变倍率',()=>{
  const view={x:131,y:-220,k:.65},w=880,h=512
  for(const contents of [[],[card('far',-7000,3600)]]){
    const projection=mapProjection(contents,view,w,h,192,125)
    const {scale,left,top}=projection
    const viewport={x:-view.x/view.k,y:-view.y/view.k,width:w/view.k,height:h/view.k}
    for(const n of [viewport,...contents]){
      assert.ok(left+n.x*scale>=9.99&&left+(n.x+n.width)*scale<=182.01)
      assert.ok(top+n.y*scale>=9.99&&top+(n.y+n.height)*scale<=115.01)
      const x=n.x+n.width/2,y=n.y+n.height/2
      const next=mapCenter(projection,left+x*scale,top+y*scale,view.k,w,h)
      assert.equal(next.k,view.k)
      near(next.x+x*next.k,w/2)
      near(next.y+y*next.k,h/2)
    }
  }
})

test('嵌入画布抵消阅读器缩放，缩放后保持鼠标下的世界坐标',()=>{
  const stage={clientWidth:600,clientHeight:240,getBoundingClientRect:()=>({left:75,top:35,width:900,height:360})}
  const point=localPointer(stage,375,155)
  assert.deepEqual(point,{x:200,y:80,scaleX:2/3,scaleY:2/3})
  const view={k:.5,x:-135,y:72}
  for(const [factor,expected] of [[.001,.02],[1.5,.75],[50,5]]){
    const next=zoomAt(view,factor,point.x,point.y)
    assert.equal(next.k,expected)
    sameAnchor(view,next,point.x,point.y)
  }
  for(const factor of [0,-1,1,NaN,Infinity])assert.equal(zoomAt(view,factor,200,80),view)
})

test('嵌入画布居中适配和分组拖动保留原始数据及连接关系',()=>{
  assert.deepEqual(fitNodes([],600,300),{x:0,y:0,k:1})
  const view=fitNodes(nodes,600,300,.85)
  assert.equal(view.k,.85)
  near(view.x+52.5*view.k,300)
  near(view.y+45*view.k,150)
  const children=enclosedNodes(group,nodes)
  assert.deepEqual(children,[a,b])
  assert.deepEqual(enclosedNodes(a,nodes),[])
  const original=structuredClone(doc)
  assert.equal(moveNodes(doc,group,children,0,0),doc)
  const next=moveNodes(doc,group,children,21,-54)
  assert.deepEqual(next,{...doc,nodes:[group,a,b].map(n=>({...n,x:n.x+21,y:n.y-54})).concat(outside)})
  assert.deepEqual(doc,original)
})

test('由所选卡片建分组，标题留在框内，适应视图时避开左侧工具栏',async()=>{
  const {railWidth,groupBounds}=await import('../src/boardGeometry.js')
  assert.equal(railWidth(418,680),0)
  assert.equal(railWidth(1000,400),0)
  const box=groupBounds([a,b])
  for(const n of [a,b]){
    assert.ok(n.x>box.x&&n.y-34>box.y)
    assert.ok(n.x+n.width<box.x+box.width&&n.y+n.height<box.y+box.height)
  }
  const row=[card('first',0,0),card('last',1200,0)]
  const v=frameView(820,640,row)
  assert.ok(v.x>railWidth(820,640))
  assert.ok(v.x+1240*v.k<820)
})
