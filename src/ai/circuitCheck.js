import {t} from '../i18n.js'
// Run a small, explicit combinational check. No model-supplied formula is
// evaluated. The reference answers come from arithmetic and data selection.
const half={get name(){return t('半加器','Half adder')},inputs:['A','B'],outputs:['S','C'],expected:(a,b)=>[(a+b)%2,Math.floor((a+b)/2)]}
const full={get name(){return t('全加器','Full adder')},inputs:['A','B','CI'],outputs:['S','CO'],expected:(a,b,c)=>[(a+b+c)%2,Math.floor((a+b+c)/2)]}
const subtract={get name(){return t('半减器','Half subtractor')},inputs:['A','B'],outputs:['D','BO'],expected:(a,b)=>[(a-b+2)%2,Number(a<b)]}
const mux={get name(){return t('二选一选择器','2:1 multiplexer')},inputs:['D0','D1','S'],outputs:['Y'],expected:(d0,d1,s)=>[s?d1:d0]}

function reference(question){
  const q=question.normalize('NFKC').toLowerCase()
  if(/补全|扩展|追加|改造|补充|增添|添加|已有|现有|接上|非标准|自定义|对比|比较|级联|多位|(?:[2-9]|\d{2,}|[两二三四五六七八九十])\s*-?\s*(?:位|bits?)|extend|append|custom/.test(q))return null
  const isFull=/全加(?:法)?器|full[\s-]*adder/.test(q)
  const isHalf=/半加(?:法)?器|half[\s-]*adder/.test(q)
  const isSub=/半减(?:法)?器|half[\s-]*subtractor/.test(q)
  const isMux=/二选一|2\s*选\s*1|(?:mux|multiplexer)\s*2\b|2\s*(?::|[- ]?to[- ]?)\s*1\s*(?:mux|multiplexer)/.test(q)
  if(Number(isFull||isHalf)+Number(isSub)+Number(isMux)!==1)return null
  if(isFull)return full
  if(isHalf)return /两个半加|多个半加|two half/.test(q)?null:half
  if(isSub)return /b\s*(?:减去?|[-−])\s*a/.test(q)?null:subtract
  return mux
}

const chinese={'与门':'AND','或门':'OR','非门':'NOT','反相器':'NOT','异或门':'XOR','同或门':'XNOR','异或非门':'XNOR','与非门':'NAND','或非门':'NOR'}
const operations={
  AND:xs=>Number(xs.every(Boolean)), OR:xs=>Number(xs.some(Boolean)),
  XOR:xs=>xs.reduce((p,x)=>p^x,0), NOT:xs=>1-xs[0],
  NAND:xs=>1-operations.AND(xs), NOR:xs=>1-operations.OR(xs), XNOR:xs=>1-operations.XOR(xs),
}
const halfModule=/半加(?:法)?器|HALF[\s_-]*ADDER|(?:^|[^A-Z])HA(?![A-Z])/
function gate(name){
  // A named module can have several outputs. A formula in its caption
  // doesn't establish which internal signal feeds which wire.
  const label=name.split('=')[0]
  if(halfModule.test(label))return null
  const matches=label.match(/异或非门|与非门|或非门|异或门|同或门|反相器|与门|或门|非门|(?<![A-Z])(?:XNOR|XOR|NAND|NOR|AND|OR|NOT)(?![A-Z])/g)||[]
  const names=new Set(matches.map(m=>chinese[m]||m))
  return names.size===1?[...names][0]:null
}

// Only map unambiguous terminal names. In particular, don't guess the
// subtractor's operand order, or which MUX input is selected by zero.
const aliases={
  A:['A'], B:['B'], CI:['CI','CIN','C','CARRYIN','进位输入','输入进位','低位进位'],
  C:['C','CO','COUT','CARRY','CARRYOUT','进位','进位输出','输出进位'],
  S:['S','SUM','和','和位','和输出','输出和'], D:['D','DIFF','DIFFERENCE','差','差位'],
  BO:['BO','B','BOUT','BORROW','BORROWOUT','借位','借位输出','输出借位'],
  D0:['D0','I0','IN0','X0','A'], D1:['D1','I1','IN1','X1','B'], Y:['Y','OUT','Z','F','输出']
}
aliases.CO=aliases.C
function terminals(pins,items,spec){
  if(pins.length!==items.length)return null
  const ids=pins.map(pin=>{
    const allowed=spec===mux&&pin==='S'?['S','SEL','SELECT','选择','选择端','选择信号']:aliases[pin]
    const item=items.filter(p=>{
      const name=p.name.split('=')[0].replace(/[\s_()：:-]/g,'')
      const key=name.replace(/^(?:INPUT|OUTPUT|DATA|SELECT)/,'').replace(/[^A-Z\d]/g,'')
      return allowed.includes(name)||allowed.includes(key)
    })
    return item.length===1?item[0].id:null
  })
  return ids.includes(null)||new Set(ids).size!==ids.length?null:ids
}

function verify(spec,order){
  const inputs=terminals(spec.inputs,order.filter(n=>n.role==='input'),spec)
  const outputs=terminals(spec.outputs,order.filter(n=>n.role==='output'),spec)
  if(!inputs||!outputs||order.some(n=>n.role==='gate'&&!n.op))return null
  const rows=[]
  for(let i=0;i<2**inputs.length;i++){
    const bits=Array.from(i.toString(2).padStart(inputs.length,'0'),Number)
    const values=new Map(inputs.map((id,j)=>[id,bits[j]]))
    for(const n of order){
      if(n.role==='input')continue
      const xs=n.sources.map(id=>values.get(id))
      values.set(n.id,n.role==='output'?xs[0]:operations[n.op](xs))
    }
    const expected=spec.expected(...bits).join(' ')
    const actual=outputs.map(id=>values.get(id)).join(' ')
    rows.push({inputs:bits.join(' '),expected,actual,ok:actual===expected})
  }
  return {name:spec.name,inputNames:spec.inputs,outputNames:spec.outputs,
    total:rows.length,passed:rows.filter(row=>row.ok).length,rows}
}

export function checkCircuit({doc,added},question=''){
  const warnings=[]
  const result={warnings,truth:null}
  if(doc.moyuDiagram!=='logic'||doc.moyuLogicMode==='free'||!added.nodes.length)return result
  if(added.nodes.some(n=>!['input','gate','output'].includes(n.moyuLogic)))return result
  const nodes=new Map(added.nodes.map(n=>{
    const name=String(n.moyuTitle||n.text||'').normalize('NFKC').toUpperCase()
    return [n.id,{id:n.id,name,role:n.moyuLogic,op:gate(name),sources:[],used:false}]
  }))
  for(const {fromNode,toNode} of added.edges){
    const from=nodes.get(fromNode),to=nodes.get(toNode)
    if(!from||!to)return result // An existing node supplies or consumes signals.
    to.sources.push(from.id)
    from.used=true
  }
  const items=[...nodes.values()]
  if(/时序|反馈|触发器|锁存|寄存|计数器|feedback|flip.flop|latch/i.test(question))return result
  const spec=reference(question)
  // The drawing protocol caps the graph at 24 nodes. Topological order
  // excludes feedback without recursion and works for arbitrary node order.
  const done=new Set(),order=[]
  for(;;){
    const next=items.find(n=>!done.has(n.id)&&n.sources.every(id=>done.has(id)))
    if(!next)break
    order.push(next)
    done.add(next.id)
  }
  if(order.length!==items.length){
    if(spec)warnings.push(t('接线形成了回路，无法按组合电路验证。','A feedback loop prevents combinational circuit checks.'))
    return result
  }
  if(spec&&items.some(n=>n.role==='gate'&&!n.op&&halfModule.test(n.name))){
    warnings.push(t('半加器模块未展开，无法验证','Expand the half adder modules to check the ')+spec.name+t('的真值。请将每个半加器展开为异或门和与门，分别接出和与进位。',' truth table. Use an XOR and an AND gate for each sum and carry.'))
  }
  for(const n of items){
    const count=n.sources.length
    const label=t('「','“')+n.name.slice(0,30)+t('」','”')
    if(!count&&!n.used)warnings.push(label+t('没有接线。',' has no wires.'))
    else if(n.role==='input'&&count)warnings.push(label+t('是输入端，请检查接线方向。',' is an input. Check wire direction.'))
    else if(n.role==='output'&&count!==1)warnings.push(label+t('应接收一路信号。',' needs one incoming signal.'))
    else if(n.role==='output'&&n.used)warnings.push(label+t('是输出端，请从它上游的信号节点分支。',' is an output. Branch from the upstream signal instead.'))
    else if(n.role==='gate'){
      if(n.op==='NOT'&&count!==1)warnings.push(label+t('应接收一路输入。',' needs one input.'))
      else if(n.op&&n.op!=='NOT'&&count<2)warnings.push(label+t('至少需要两路输入。',' needs at least two inputs.'))
      else if(!n.used&&n.op)warnings.push(label+t('的输出没有接线。',' has an unconnected output.'))
    }
  }
  if(!items.some(n=>n.role==='output')&&(spec||items.some(n=>n.role==='gate'&&n.op)))warnings.push(t('图中没有输出端，请检查是否缺少输出。','No output terminals found. Check for missing outputs.'))
  if(warnings.length>3)warnings.splice(3,warnings.length-3,t('另有 ','Another ')+(warnings.length-3)+t(' 处接线需要检查。',' connections need review.'))
  if(!spec||warnings.length)return result
  result.truth=verify(spec,order)
  if(!result.truth)warnings.push(t('未能识别','Some pins or gates in the ')+spec.name+t('的全部引脚或逻辑门，无法验证真值。',' were not recognized. Cannot verify the truth table.'))
  else if(result.truth.passed<result.truth.total)warnings.push(t('有 ','Outputs differ from expected for ')+(result.truth.total-result.truth.passed)+t(' 组输入的实际输出与预期不符。',' input combinations.'))
  return result
}
