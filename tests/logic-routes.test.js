import test from 'node:test'
import assert from 'node:assert/strict'
import {logicRoutes} from '../src/logicRoutes.js'
import {makeLogicDoc} from '../src/logicModel.js'
import {arrowHead} from '../src/canvas.js'
import {dropSide,inputSide,reverseWire} from '../src/circuitPorts.js'

const node=(id,x,y)=>({id,x,y,width:144,height:76,type:'text',text:id,moyuLogic:'gate'})
const edge=(fromNode,toNode,label='')=>({id:fromNode+'-'+toNode,fromNode,toNode,label})
const box=n=>[n.x,n.y,n.x+n.width,n.y+n.height]
const overlaps=([l,t,r,b],[x,y,u,v])=>x<r&&l<u&&y<b&&t<v

// Test the actual SVG instructions. Testing only the router segments missed
// quadratic rounding added between those same points in the displayed wire.
function verifyCircuit(path){
  const {segments,start,end,d}=path
  assert.ok(segments.length)
  assert.doesNotMatch(d,/NaN|undefined|Infinity/)
  const points=[start.slice(0,2),...segments.map(([,q])=>q)]
  assert.equal(d,points.map((p,i)=>(i?'L ':'M ')+p.join(' ')).join(' '))
  assert.deepEqual(end.slice(0,2),points.at(-1))
  assert.ok(arrowHead(start,9)&&arrowHead(end,9))
  let horizontal
  for(const [i,[[x,y],[u,v]]] of segments.entries()){
    assert.deepEqual([x,y],points[i])
    assert.notEqual(x===u,y===v,'每段都必须有长度且只沿一个坐标轴延伸')
    assert.notEqual(horizontal,y===v,'连续的同向线段必须合并')
    horizontal=y===v
  }
}

function verify(path,nodes){
  assert.doesNotMatch(path.d,/NaN|undefined|Infinity/)
  assert.ok(arrowHead(path.end,9))
  for(const [[x,y],[u,v]] of path.segments){
    assert.ok(x===u||y===v,'走线必须水平或竖直')
    const line=[Math.min(x,u),Math.min(y,v),Math.max(x,u),Math.max(y,v)]
    for(const n of nodes)assert.ok(!overlaps(box(n),line),'连线穿过 '+n.text)
  }
}

test('半加器四个输入分支各转一次，两条输出直连，所有公式和信号标签居中且互不遮挡',()=>{
  const doc=makeLogicDoc('halfAdder'),before=JSON.stringify(doc)
  const routes=logicRoutes(doc.nodes,doc.edges)
  const labels=[]
  assert.equal(routes.size,6)
  for(const e of doc.edges){
    const path=routes.get(e.id)
    verifyCircuit(path)
    verify(path,doc.nodes)
    const a=doc.nodes.find(n=>n.id===e.fromNode)
    const input=a.moyuLogic==='input'
    assert.equal(path.segments.length,input?2:1)
    assert.equal(path.end[2]===0,input)
    const {text,x,y,width,height}=path.label
    assert.equal(text,e.label)
    const [[x0,y0],[x1]]=path.segments[0]
    assert.equal(x,(x0+x1)/2)
    assert.equal(y,y0)
    assert.ok(width+26<Math.abs(x0-x1))
    const bounds=[x-width/2,y-height/2,x+width/2,y+height/2]
    assert.ok([...doc.nodes.map(box),...labels].every(other=>!overlaps(bounds,other)))
    labels.push(bounds)
  }
  assert.equal(JSON.stringify(doc),before)
  assert.deepEqual(logicRoutes(doc.nodes,doc.edges),routes)
})

test('拖动模块后端点重新选择方向，绕开途中模块',()=>{
  const a=node('a',0,0),b=node('b',530,0),block=node('block',250,0)
  const routes=ns=>logicRoutes(ns,[edge('a','b','输出信号')]).get('a-b')
  assert.equal(routes([a,b]).segments.length,1)
  const nodes=[a,b,block]
  const path=routes(nodes)
  assert.ok(path.segments.length>=3)
  verifyCircuit(path)
  verify(path,nodes)
  const moved=[a,{...b,x:-380,y:260},block]
  const turn=routes(moved)
  verify(turn,moved)
  assert.ok(turn.start[2]>0&&turn.end[3]>0)
})

test('同侧多条输入分支落在圆周上，回路可见，不合法的悬空边不渲染',()=>{
  const input={...node('a',0,0),moyuLogic:'input',width:66,height:66}
  const nodes=[input,node('b',300,-28),node('c',300,88)]
  const routes=logicRoutes(nodes,[edge('a','b'),edge('a','c'),edge('b','b'),edge('x','b')])
  assert.equal(routes.size,3)
  const ab=routes.get('a-b'),ac=routes.get('a-c')
  assert.ok(ab.start[1]<ac.start[1])
  for(const {start:[x,y]} of [ab,ac])assert.ok(Math.abs(Math.hypot(x-33,y-33)-33)<.001)
  const loop=routes.get('b-b')
  assert.ok(loop.segments.length>=4)
  verifyCircuit(loop)
  verify(loop,nodes)
})

test('水平与垂直导线交叉时，避免标签压在交叉点上',()=>{
  const nodes=[node('a',-320,0),node('b',320,0),node('c',0,-220),node('d',0,220)]
  const routes=logicRoutes(nodes,[edge('a','b','数据'),edge('c','d','使能')])
  for(const p of routes.values()){
    const {x,y,width,height}=p.label
    assert.ok(Math.abs(x-72)>width/2||Math.abs(y-38)>height/2)
  }
})

test('紧邻模块的走线绕出边界，拖至重合时无 NaN 或不可用箭头',()=>{
  const a=node('a',0,0)
  for(const b of [node('b',144,0),node('b',0,76)]){
    const path=logicRoutes([a,b],[edge('a','b','反馈')]).get('a-b')
    verify(path,[a,b])
    assert.ok(path.segments.length>=3)
    assert.equal(path.label.text,'反馈')
  }
  const p=logicRoutes([a,node('b',0,0)],[edge('a','b')]).get('a-b')
  assert.ok(arrowHead(p.end,9))
  assert.doesNotMatch(p.d,/NaN|undefined/)
})

test('自由画布的学习复盘示例保留曲线、回路和完整的分支标注',()=>{
  const {nodes,edges}=makeLogicDoc('flow','free')
  const before=JSON.stringify({nodes,edges})
  const routes=logicRoutes(nodes,edges,'free')
  const labels=[]
  assert.equal(routes.size,edges.length)
  assert.ok([...routes.values()].filter(p=>p.d.includes(' C ')).length>=2)
  for(const e of edges){
    const path=routes.get(e.id)
    assert.ok(arrowHead(path.end,9))
    if(!e.label)continue
    const {x,y,width,height,text}=path.label
    assert.equal(text,e.label)
    const bounds=[x-width/2,y-height/2,x+width/2,y+height/2]
    assert.ok([...nodes.map(box),...labels].every(other=>!overlaps(bounds,other)))
    labels.push(bounds)
  }
  assert.equal(JSON.stringify({nodes,edges}),before)
})

test('自由画布来回连线分别贴合主题胶囊与判断菱形的真实轮廓',()=>{
  const topic={...node('a',0,0),width:136,height:62,moyuLogic:'topic'}
  const decision={...node('b',380,0),width:180,height:112,moyuLogic:'decision'}
  const edges=[edge('a','b','检查'),edge('b','a','复习')]
  const routes=logicRoutes([topic,decision],edges,'free')
  const ab=routes.get('a-b'),ba=routes.get('b-a')
  assert.notDeepEqual(ab.start.slice(0,2),ba.end.slice(0,2))
  for(const [x,y] of [ab.start,ba.end])assert.ok(Math.abs(Math.hypot(x-105,y-31)-31)<.001)
  for(const [x,y] of [ab.end,ba.start])assert.ok(Math.abs(Math.abs(x-470)/90+Math.abs(y-56)/56-1)<.001)
  for(const path of [ab,ba]){
    assert.ok(path.label)
    assert.match(path.d,/ C /)
  }
  const down=logicRoutes([topic,{...decision,x:0,y:300}],edges,'free')
  for(const [x,y] of [down.get('a-b').end,down.get('b-a').start]){
    assert.ok(Math.abs(Math.abs(x-90)/90+Math.abs(y-356)/56-1)<.001)
  }
})

test('自由画布避开中间步骤，忽略悬空箭头，电路图仍然保持直角走线',()=>{
  const a=node('a',0,0),b=node('b',530,130),block=node('block',250,70)
  const nodes=[a,b,block].map(n=>({...n,moyuLogic:'step'}))
  const wires=[edge('a','b','继续'),edge('b','x')]
  const free=logicRoutes(nodes,wires,'free')
  assert.equal(free.size,1)
  verify(free.get('a-b'),nodes)
  const simple=logicRoutes([a,b],wires,'free').get('a-b')
  assert.match(simple.d,/ C /)
  verifyCircuit(logicRoutes([a,b],wires,'circuit').get('a-b'))
  assert.deepEqual(logicRoutes([a,b],wires,'circuit'),logicRoutes([a,b],wires))
})


test('旧直线、曲线和自定义弯折在电路中只输出硬直角，原始文件不变',()=>{
  const a={...node('a',.125,.375),width:66,height:66,moyuLogic:'input'}
  const b=node('b',476.125,167.375),block=node('block',192,55)
  for(const moyuRoute of ['straight','auto','curve','elbow']){
    const wire={...edge('a','b','数据'),moyuRoute,moyuBend:{x:34,y:-52},
      fromSide:'right',toSide:'left',moyuFromOffset:.23,moyuToOffset:.91}
    const nodes=[a,b,block],before=JSON.stringify({wire,nodes})
    const path=logicRoutes(nodes,[wire]).get(wire.id)
    verifyCircuit(path)
    verify(path,[block])
    assert.equal(JSON.stringify({wire,nodes}),before)
  }
})

test('拖动经过贴边、重合和不同方向的固定端口时仍为连续直角折线',()=>{
  const sides=['left','right','top','bottom']
  for(const [x,y] of [[0,0],[144,0],[0,76],[146,1],[375,-82],[-350,120]]){
    const nodes=[node('a',0,0),node('b',x,y)]
    for(const fromSide of sides)for(const toSide of sides)for(const offset of [0,.5,1]){
      const wire={...edge('a','b'),fromSide,toSide,moyuFromOffset:offset,moyuToOffset:1-offset}
      const path=logicRoutes(nodes,[wire]).get(wire.id)
      verifyCircuit(path)
    }
  }
  const nodes=[node('a',0,0),node('b',144,0)]
  const pinned={...edge('a','b'),fromSide:'right',toSide:'left'}
  const path=logicRoutes(nodes,[pinned]).get(pinned.id)
  verify(path,nodes)
  assert.ok(path.segments.length>=3,'相贴时需从外部绕行')
})

const pin=(id,x,y)=>({...node(id,x,y),moyuLogic:'input',width:66,height:66})

test('与门 A、B 自动从左侧分开输入，移动后重新排序，图文件没有自动写入的端口',()=>{
  const gate=node('and',210,5)
  const nodes=[pin('A',0,0),pin('B',-6,128),gate]
  const wires=[edge('A','and','A'),edge('B','and','B')]
  const before=JSON.stringify({nodes,wires})
  const route=()=>logicRoutes(nodes,wires)
  const paths=route()
  assert.equal(paths.get('A-and').segments.length,1)
  for(const p of paths.values()){
    verifyCircuit(p)
    verify(p,nodes)
    assert.ok(p.label)
    assert.equal(p.end[0],gate.x)
    assert.ok(p.end[2]>0)
  }
  const delta=paths=>paths.get('B-and').end[1]-paths.get('A-and').end[1]
  assert.ok(delta(paths)>20)
  assert.deepEqual(paths,logicRoutes(nodes,[...wires].reverse()))
  assert.equal(JSON.stringify({nodes,wires}),before)
  nodes[1].y=-122
  assert.ok(delta(route())< -20)
  assert.equal(logicRoutes(nodes,wires.slice(0,1)).get('A-and').end[1],43)
})

test('四个方向均可容纳多路输入，按信号源顺序排布，外侧分支独立折弯',()=>{
  for(const side of ['left','right','top','bottom']){
    const gate=node('g',0,0),h=side==='left'||side==='right'
    const dir=side==='left'||side==='top'?-1:1
    const inputs=Array.from({length:8},(_,i)=>{
      const pos=(i-3.5)*114
      return pin(String(i),39+(h?dir*248:pos),5+(h?pos:dir*248))
    })
    const nodes=[gate,...inputs]
    for(const manual of [false,true]){
      const wires=inputs.map(a=>manual?inputSide(edge(a.id,'g'),side):edge(a.id,'g'))
      const paths=[...logicRoutes(nodes,wires).values()]
      const axis=h?0:1
      for(const [i,p] of paths.entries()){
        verifyCircuit(p)
        verify(p,nodes)
        assert.equal(p.end[axis],dir<0?0:h?gate.width:gate.height)
        assert.ok(p.end[2+axis]*dir<0)
        if(i){
          const distance=p.end[1-axis]-paths[i-1].end[1-axis]
          assert.ok(distance>5&&p.arrowLimit<=distance+1e-7)
        }
      }
      assert.equal(new Set(paths.slice(0,4).map(p=>p.segments[0][1][axis])).size,4)
    }
  }
})

test('多个重复旧端口分开显示，唯一自定义端口和不同方向的固定输入保留',()=>{
  const nodes=[node('g',310,0),...[-200,-80,40,160].map((y,i)=>pin(String(i),0,y))]
  const wires=nodes.slice(1).map((a,i)=>({...edge(a.id,'g'),toSide:i===3?'bottom':'left',moyuToOffset:i===0?.2:.5}))
  const raw=JSON.stringify(wires)
  const paths=logicRoutes(nodes,wires)
  assert.deepEqual(paths.get('0-g').end.slice(0,2),[310,76*.2])
  assert.equal(new Set(['0-g','1-g','2-g'].map(id=>paths.get(id).end[1])).size,3)
  assert.equal(paths.get('3-g').end[1],76)
  assert.equal(JSON.stringify(wires),raw)
  for(const p of paths.values())verifyCircuit(p)
})

test('手动选边支持缩放、返回自动和反转连线，两次反转恢复原端口',()=>{
  const wire={...edge('a','b','A'),fromSide:'right',toSide:'top',moyuFromOffset:.4,moyuToOffset:.32}
  for(const k of [.1,.75,2.25]){
    const width=144*k,height=76*k,box={top:15,left:21,right:21+width,bottom:15+height,width,height}
    for(const [x,y,side] of [[.5,.5,undefined],[.01,.5,'left'],[.99,.5,'right'],[.5,.01,'top'],[.5,.99,'bottom']])
      assert.equal(dropSide(box,21+x*width,15+y*height),side)
  }
  const pinned=inputSide(wire,'bottom')
  assert.equal(pinned.toSide,'bottom')
  assert.equal(pinned.moyuToOffset,undefined)
  assert.equal(reverseWire(pinned).fromSide,'bottom')
  assert.equal(inputSide(pinned,'').toSide,undefined)
  assert.deepEqual(reverseWire(reverseWire(wire)),wire)
  assert.equal(wire.moyuToOffset,.32)
})

