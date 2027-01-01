import {t} from './i18n.js'
import {logicRoutes} from './logicRoutes.js'
import {id} from './canvas.js'

const roles = new Map([
  ['input',  {width:66,  height:66, color:'#5285c4'}],
  ['gate',   {width:144, height:76, color:'#9171c5'}],
  ['output', {width:90,  height:60, color:'#57996c'}],
  ['topic',   {width:136, height:62,  color:'#5285c4'}],
  ['step',    {width:148, height:72,  color:'#38968a'}],
  ['decision',{width:180, height:112, color:'#cc8d3a'}],
])

// Logic documents made before the mode picker are circuit diagrams.
export function logicMode(doc) {
  return doc?.moyuLogicMode==='free' ? 'free' : 'circuit'
}

export function makeLogicNode(kind, text, x=0, y=0) {
  if (!roles.has(kind)) throw new Error(t('请选择有效的节点类型','Select a valid node type'))
  return {id:id(), type:'text', text, moyuLogic:kind, ...roles.get(kind), x:Math.round(x), y:Math.round(y)}
}

function wire(from, to, label, mode='circuit') {
  return {id:id(), fromNode:from.id, toNode:to.id, label, moyuRoute:mode==='free' ? 'curve' : 'elbow'}
}

export function makeLogicDoc(template='blank', mode) {
  const doc={moyuDiagram:'logic',nodes:[],edges:[]}
  if (mode===undefined && template==='blank') return doc
  mode ??= template==='flow' ? 'free' : 'circuit'
  if (mode!=='free' && mode!=='circuit') throw new Error(t('请选择自由画布或电路图','Choose Freeform or Circuit'))
  doc.moyuLogicMode=mode
  if (template==='blank') return doc
  if (template==='flow' && mode==='free') {
    const topic=makeLogicNode('topic',t('学习复盘','Study review'),0,25)
    const recall=makeLogicNode('step',t('合上笔记复述','Recall without notes'),212,20)
    const check=makeLogicNode('decision',t('能讲清吗','Can you explain it?'),474,0)
    const finish=makeLogicNode('step',t('整理要点','Summarize'),774,20)
    const revise=makeLogicNode('step',t('查漏补缺','Review gaps'),340,226)
    return {...doc,nodes:[topic,recall,check,finish,revise],edges:[
      wire(topic,recall,'',mode), wire(recall,check,'',mode), wire(check,finish,t('能','Yes'),mode),
      wire(check,revise,t('不能','No'),mode), wire(revise,recall,t('再试','Retry'),mode),
    ]}
  }
  if (template !== 'halfAdder' || mode !== 'circuit') throw new Error(t('无法识别当前模式的逻辑图模板','Unknown template for this mode'))
  const a = makeLogicNode('input',t('输入 A','Input A')), b = makeLogicNode('input',t('输入 B','Input B'))
  const xor = makeLogicNode('gate',t('异或门 XOR','XOR')), and = makeLogicNode('gate',t('与门 AND','AND'))
  const s = makeLogicNode('output',t('和 S','S')), c = makeLogicNode('output',t('进位 C','C'))
  return arrangeLogic({
    ...doc, nodes:[a,b,xor,and,s,c],
    edges:[wire(a,xor,'A'),wire(b,xor,'B'),wire(a,and,'A'),wire(b,and,'B'),
      wire(xor,s,'S = A ⊕ B'),wire(and,c,'C = A ∧ B')],
  })
}

// Two inputs feeding two parallel gates with their own outputs form a diamond.
// Recognize topology, not node IDs, so rearranging imported diagrams works too.
function diamond(cards, neighbors) {
  if (cards.length !== 6) return false
  const role = kind => cards.filter(p => p.node.moyuLogic === kind)
  const inputs = role('input'), gates = role('gate'), outputs = role('output')
  if (inputs.length !== 2 || gates.length !== 2 || outputs.length !== 2) return false
  if (!inputs.every(p => neighbors.get(p).size === 2 && gates.every(g => neighbors.get(p).has(g)))) return false
  if (!outputs.every(p => neighbors.get(p).size === 1)) return false
  const [a,b] = inputs, [l,r] = gates
  const left = outputs.find(p => neighbors.get(l).has(p)), right = outputs.find(p => neighbors.get(r).has(p))
  if (!left || !right || left === right || gates.some(p => neighbors.get(p).size !== 3)) return false
  const dx = Math.max(a.w,b.w)/2 + 35
  const dy = Math.max(l.h,r.h,left.h,right.h)/2 + 62
  a.x = b.x = 0
  a.y = -dy-a.h/2
  b.y = dy+b.h/2
  left.y = l.y = right.y = r.y = 0
  l.x = -dx-l.w/2
  r.x = dx+r.w/2
  left.x = -dx-l.w-114-left.w/2
  right.x = dx+r.w+114+right.w/2
  return true
}

// A stable ring seed and undirected springs keep feedback loops open. Edge
// direction controls arrows only, never ranks or rows. No random coordinates.
function relax(cards, links) {
  if (cards.length > 180) {
    // Bound the cost of arranging exceptionally large components.
    const cols = Math.ceil(Math.sqrt(cards.length))
    const w = Math.max(...cards.map(p => p.w))+112, h = Math.max(...cards.map(p => p.h))+88
    cards.forEach((p,i) => {
      const row = Math.floor(i/cols)
      p.x = (row%2 ? cols-1-i%cols : i%cols)*w
      p.y = row*h
    })
    return
  }
  const radius = 100*Math.sqrt(cards.length)
  cards.forEach((p,i) => {
    const angle = Math.PI*(2*i/cards.length-1)
    p.x = radius*Math.cos(angle)
    p.y = .78*radius*Math.sin(angle)
  })
  function push(a,b,spring) {
    const dx=b.x-a.x, dy=b.y-a.y, d=Math.max(.1,Math.hypot(dx,dy))
    const strength = spring ? .17*(d-174) : -13000/(d*d+10)
    const x = strength*dx/d, y = strength*dy/d
    a.fx += x
    a.fy += y
    b.fx -= x
    b.fy -= y
  }
  for (let step=0; step<80; step++) {
    for (const p of cards) {
      p.fx = -.012*p.x
      p.fy = -.012*p.y
    }
    for (let i=1; i<cards.length; i++) {
      for (let j=0; j<i; j++) push(cards[i],cards[j],false)
    }
    for (const [a,b] of links) push(a,b,true)
    for (const p of cards) {
      const limit = Math.min(1,(80-step)*.6 / (Math.hypot(p.fx,p.fy)||1))
      p.x += p.fx*limit
      p.y += p.fy*limit
    }
  }
  // Project each center to the nearest free point along a horizontal or
  // vertical track. Unlike force alone this guarantees a real gap between boxes.
  for (let i=0; i<cards.length; i++) {
    const p = cards[i], prior = cards.slice(0,i)
    function shift(axis,other,size,cross,gap,pad) {
      const spans = prior.filter(q => Math.abs(p[other]-q[other]) < (p[cross]+q[cross])/2+pad)
        .map(q => {
          const distance = (p[size]+q[size])/2+gap
          return [q[axis]-distance,q[axis]+distance]
        }).sort((a,b) => a[0]-b[0])
      let low=p[axis], high=low
      for (const [start,end] of spans) if (start<high && high<end) high=end
      for (const [start,end] of spans.reverse()) if (start<low && low<end) low=start
      return high-p[axis] < p[axis]-low ? high : low
    }
    const x = shift('x','y','w','h',100,78), y = shift('y','x','h','w',78,100)
    if (Math.abs(x-p.x) < Math.abs(y-p.y)) p.x=x
    else p.y=y
  }
}

// The model may serialize a graph in any order. Keep the spring layout, but
// for small circuits try other ring seeds when the actual routed wires overlap,
// cross or leave no space for a label. Rendering and dragging never run this.
function routeCost(doc){
  const free=logicMode(doc)==='free'
  const paths=logicRoutes(doc.nodes,doc.edges,free?'free':'circuit')
  let cost=0
  const lines=[]
  for(const edge of doc.edges){
    const path=paths.get(edge.id)
    if(!path)continue
    if(edge.label&&!path.label)cost+=50
    else if(path.label?.text.endsWith('…'))cost+=18
    if(free)continue
    for(const [[x,y],[u,v]] of path.segments){
      const left=Math.min(x,u),right=Math.max(x,u),top=Math.min(y,v),bottom=Math.max(y,v)
      for(const s of lines){
        if(s.path===path)continue
        const dx=Math.min(right,s.right)-Math.max(left,s.left)
        const dy=Math.min(bottom,s.bottom)-Math.max(top,s.top)
        if(dx<0||dy<0)continue
        if(dx>0||dy>0)cost+=25
        else if(left!==s.left&&right!==s.right&&top!==s.top&&bottom!==s.bottom)cost+=4
      }
      lines.push({left,right,top,bottom,path})
    }
  }
  return cost
}

export function arrangeLogic(doc){
  let best=arrangeOnce(doc)
  const {nodes,edges}=doc
  if(nodes.length<4||nodes.length>24||edges.length<3||edges.length>48)return best
  let cost=routeCost(best)
  if(!cost)return best
  // Seed the ring with connected walks. Visit short branches first to keep
  // terminals near their drivers. IDs, arrows and array order stay unchanged.
  const adj=new Map(nodes.map(n=>[n.id,[]]))
  for(const {fromNode:a,toNode:b} of edges){
    if(!adj.has(a)||!adj.has(b))continue
    adj.get(a).push(b)
    adj.get(b).push(a)
  }
  // The wire list is unordered too. Resolve equal degrees by preferring
  // the branch with fewer connections one step further out.
  const branchSize=new Map()
  for(const [id,side] of adj)branchSize.set(id,side.reduce((sum,n)=>sum+adj.get(n).length,0))
  for(const side of adj.values())side.sort((a,b)=>adj.get(a).length-adj.get(b).length||branchSize.get(a)-branchSize.get(b))
  const byId=new Map(nodes.map(n=>[n.id,n]))
  const attempts=edges.length<=14?12:edges.length<=24?6:2
  for(const root of nodes.slice(0,attempts)){
    const seen=new Set()
    function walk(id){
      if(seen.has(id))return
      seen.add(id)
      for(const n of adj.get(id))walk(n)
    }
    walk(root.id)
    for(const n of nodes)walk(n.id)
    const order=Array.from(seen,id=>byId.get(id))
    // Opposite seeds also reverse collision resolution priority, useful at fan-outs.
    const turns=adj.get(root.id).length===1&&edges.length<=14?[0,Math.floor(order.length/2)]:[0]
    for(const turn of turns){
      const trial=arrangeOnce({...doc,nodes:order.slice(turn).concat(order.slice(0,turn))})
      const next=routeCost(trial)
      if(next>=cost)continue
      cost=next
      const placed=new Map(trial.nodes.map(n=>[n.id,n]))
      best={...doc,nodes:nodes.map(n=>placed.get(n.id))}
      if(!cost)return best
    }
  }
  return best
}

function arrangeOnce(doc) {
  if (doc.nodes.length < 2) return {...doc, nodes:[...doc.nodes]}
  const points = doc.nodes.map((node,index) => ({node,index,w:node.width,h:node.height}))
  const byId = new Map(points.map(p => [p.node.id,p]))
  const neighbors = new Map(points.map(p => [p,new Set()]))
  for (const edge of doc.edges) {
    const a=byId.get(edge.fromNode), b=byId.get(edge.toNode)
    if (!a || !b || a===b) continue
    neighbors.get(a).add(b)
    neighbors.get(b).add(a)
  }
  const seen = new Set(), groups = []
  for (const root of points) {
    if (seen.has(root)) continue
    const cards = [root], links = []
    seen.add(root)
    for (const p of cards) {
      for (const q of neighbors.get(p)) {
        if (p.index<q.index) links.push([p,q])
        if (seen.has(q)) continue
        seen.add(q)
        cards.push(q)
      }
    }
    cards.sort((a,b) => a.index-b.index)
    if (cards.length===1) root.x=root.y=0
    else if (!diamond(cards,neighbors)) relax(cards,links)
    const x = Math.min(...cards.map(p => p.x-p.w/2)), y = Math.min(...cards.map(p => p.y-p.h/2))
    let width=0, height=0
    for (const p of cards) {
      p.x=Math.round(p.x-p.w/2-x)
      p.y=Math.round(p.y-p.h/2-y)
      width=Math.max(width,p.x+p.w)
      height=Math.max(height,p.y+p.h)
    }
    groups.push({cards,width,height})
  }
  // Pack disconnected components independently. Keep the old upper-left anchor
  // so repeated arrangement never drifts and a distant view still sees the graph.
  const start = Math.min(...doc.nodes.map(n => n.x))
  let x=start, y=Math.min(...doc.nodes.map(n => n.y)), rowHeight=0
  const wrap = Math.sqrt(groups.reduce((sum,g) => sum+(g.width+120)*(g.height+112),0)*1.5)
  for (const group of groups) {
    if (x>start && x+group.width>start+wrap) {
      x=start
      y+=rowHeight+112
      rowHeight=0
    }
    for (const p of group.cards) {
      p.x+=x
      p.y+=y
    }
    x+=group.width+120
    rowHeight=Math.max(rowHeight,group.height)
  }
  return {...doc,nodes:points.map(({node,x,y}) => ({...node,x,y}))}
}

// Read a deliberately small, declarative subset of Mermaid. Never inject SVG,
// CSS, links or scripts from the source. Unconsumed syntax is always an error.
function statements(source) {
  if (typeof source !== 'string' || !source.trim()) throw new Error(t('请粘贴 Mermaid 流程图代码','Paste a Mermaid flowchart'))
  if (source.length > 32768) throw new Error(t('代码过长，请分成几张逻辑图导入','Code too long. Import it in smaller diagrams.'))
  const lines = source.trim().replace(/\r\n?/g,'\n').split('\n')
  if (/^```\s*mermaid\s*$/i.test(lines[0])) {
    if (lines.at(-1).trim() !== '```') throw new Error(t('请补全 Mermaid 代码块的结尾','Close the Mermaid code block'))
    lines[0]=''
    lines.pop()
  }
  const result = []
  for (const [i,sourceLine] of lines.entries()) {
    const line = sourceLine.trim()
    if (line.startsWith('%%') && !line.startsWith('%%{')) continue
    let start=0, quoted=false
    for (let j=0; j<=line.length; j++) {
      if (quoted && line[j]==='\\' && j+1<line.length) {j++;continue}
      if (line[j]==='"') quoted=!quoted
      if (j===line.length || (line[j]===';' && !quoted)) {
        const value=line.slice(start,j).trim()
        if (value) result.push({line:i+1,value})
        start=j+1
      }
    }
  }
  if (!/^(?:flowchart|graph)\s+(?:LR|RL|TD|TB|BT)$/i.test(result.shift()?.value || '')) {
    throw new Error(t('请以 flowchart LR 或 graph TD 等方向声明开头','Start with a direction, e.g. flowchart LR or graph TD'))
  }
  return result
}

const identifier = /^[\p{L}\p{N}_]+(?:-[\p{L}\p{N}_]+)*/u

export function importLogic(source, mode='circuit') {
  const doc=makeLogicDoc('blank',mode)
  const free=mode==='free'
  const names=new Map(), links=[], assignments=[]
  for (const {line,value} of statements(source)) {
    let rest=value
    function fail(reason) { throw new Error(t(`第 ${line} 行：${reason}`,`Line ${line}: ${reason}`)) }
    function eat(re) {
      const token=re.exec(rest)?.[0]
      if (!token) return ''
      rest=rest.slice(token.length).trimStart()
      return token
    }
    function label(end) {
      let text
      if (rest.startsWith('"')) {
        const quoted=eat(/^"(?:[^"\\]|\\.)*"/)
        if (!quoted) fail(t('请补全标签的双引号','Close the double quotes in this label'))
        try { text=JSON.parse(quoted) } catch { fail(t('请检查标签中的转义字符','Check escape characters in this label')) }
        if (!rest.startsWith(end)) fail(t('请补全标签结尾 ','Missing label ending ')+end)
      } else {
        const stop=rest.indexOf(end)
        if (stop<0) fail(t('请补全标签结尾 ','Missing label ending ')+end)
        text=rest.slice(0,stop)
        if (/-->|---|<--|==>|-\.->|"|\|/.test(text)) fail(t('包含特殊字符的标签请使用双引号','Use double quotes around labels with special characters'))
        rest=rest.slice(stop)
      }
      rest=rest.slice(end.length).trimStart()
      text=text.trim()
      if (!text || text.length>160) fail(t('节点与连线文字请保持在 1 到 160 个字符以内','Use 1–160 characters for node and connection text'))
      return text
    }
    function node() {
      const key=eat(identifier)
      if (!key || key.length>100 || /^(?:subgraph|end|click|style|direction|linkStyle|classDef|class)$/i.test(key)) {
        fail(t('请使用简单节点名称，例如 A[输入]','Use simple node names such as A[Input]'))
      }
      if (!names.has(key)) {
        if (names.size>=180) fail(t('一张图最多导入 180 个节点','Import up to 180 nodes per diagram'))
        names.set(key,{key})
      }
      const entry=names.get(key)
      const opening=eat(/^\(\(|^\(|^\[/) || (free && eat(/^\{/))
      if (opening) {
        const text=label({'[':']','((':'))','(':')','{':'}'}[opening])
        if (entry.text && entry.text!==text) fail(t('同一个节点不能声明不同名称','A node cannot have different names'))
        entry.text=text
        entry.shape=opening
      }
      if (eat(/^:::/)) assignments.push({line,key,role:eat(identifier)})
      return entry
    }
    if (/^classDef\s/.test(rest)) {
      // The diagram uses its own theme, not pasted Mermaid styling.
      if (!/^classDef\s+[\w-]+\s+[\w-]+\s*:[#\w.,:%\s-]+$/i.test(rest)) fail(t('请移除复杂的 classDef 样式','Remove complex classDef styles'))
      continue
    }
    if (eat(/^class\s+/)) {
      const keys=[]
      do {
        const key=eat(identifier)
        if (!key) fail(t('请检查 class 中的节点名称','Check the node names in class'))
        keys.push(key)
      } while (eat(/^,/))
      const role=eat(identifier)
      if (!role || rest) fail(t('请用 class A,B input 这样的格式','Use the format class A,B input'))
      for (const key of keys) assignments.push({line,key,role})
      continue
    }
    let from=node()
    while (rest) {
      let text=''
      if (eat(/^-->/)) {
        if (eat(/^\|/)) text=label('|')
      } else if (eat(/^--\s+/)) {
        text=label('-->')
      } else {
        fail(t('目前支持单向连线 A --> B 或 A -->|说明| B','Use one-way connections such as A --> B or A -->|label| B'))
      }
      const to=node()
      if (links.length>=250) fail(t('一张图最多导入 250 条连线','Import up to 250 connections per diagram'))
      from.outgoing=true
      to.incoming=true
      links.push({from,to,text})
      from=to
    }
  }
  if (!names.size) throw new Error(t('未找到节点，请添加例如 A --> B 的内容','No nodes found. Add a connection such as A --> B.'))
  for (const {line,key,role} of assignments) {
    const entry=names.get(key)
    if (!entry) throw new Error(t(`第 ${line} 行：找不到节点 ${key}`,`Line ${line}: Node ${key} not found`))
    if (free && !['topic','step','decision'].includes(role)) throw new Error(t(`第 ${line} 行：自由画布的节点类型支持 topic、step 和 decision`,`Line ${line}: Use topic, step or decision for a freeform node`))
    if (!free && !['input','gate','output'].includes(role)) throw new Error(t(`第 ${line} 行：电路图的节点类型支持 input、gate 和 output`,`Line ${line}: Use input, gate or output for a circuit node`))
    if (entry.role && entry.role!==role) throw new Error(t(`第 ${line} 行：节点 ${key} 的类型有冲突`,`Line ${line}: Conflicting types for node ${key}`))
    entry.role=role
  }
  for (const p of names.values()) {
    const inferred = free ?
      (p.shape==='{' ? 'decision' : p.shape==='((' || p.shape==='(' ? 'topic' : 'step') :
      (!p.incoming && (p.outgoing || p.shape==='((') ? 'input' : p.incoming && !p.outgoing ? 'output' : 'gate')
    p.node=makeLogicNode(p.role||inferred,p.text||p.key)
  }
  return arrangeLogic({...doc,
    nodes:Array.from(names.values(),p=>p.node),
    edges:links.map(({from,to,text})=>wire(from.node,to.node,text,mode)),
  })
}
