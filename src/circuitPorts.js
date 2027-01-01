import {sides} from './canvas.js'

const horizontal=side=>side==='left'||side==='right'
const opposite={left:'right',right:'left',top:'bottom',bottom:'top'}

// The centre means automatic. Pick by distance in display pixels, including
// the Markdown host's zoom. Cap the bands so small gates keep a usable centre.
export function dropSide(box,x,y){
  const distances={left:x-box.left,right:box.right-x,top:y-box.top,bottom:box.bottom-y}
  const side=sides.reduce((a,b)=>distances[a]<distances[b]?a:b)
  return distances[side]<=Math.min(19,Math.min(box.width,box.height)*.24)?side:undefined
}

export function inputSide(edge,side){
  const next={...edge}
  delete next.moyuToOffset
  if(sides.includes(side))next.toSide=side
  else delete next.toSide
  return next
}

export function reverseWire(edge){
  const next={...edge,fromNode:edge.toNode,toNode:edge.fromNode}
  for(const [a,b] of [['fromSide','toSide'],['moyuFromOffset','moyuToOffset']]){
    delete next[a]
    delete next[b]
    if(edge[a]!=null)next[b]=edge[a]
    if(edge[b]!=null)next[a]=edge[b]
  }
  return next
}

function clearances(a,b){
  return {
    left:b.x-a.x-a.width,right:a.x-b.x-b.width,
    top:b.y-a.y-a.height,bottom:a.y-b.y-b.height,
  }
}

// Register only incoming branches. Preserve explicit sides and let isolated
// diagonals and opposite inputs (e.g. a diamond layout) keep their short elbows.
export function groupInputs(branches){
  const targets=new Map(),pivots=new Map()
  for(const branch of branches){
    const {a,b}=branch
    if(a===b)continue
    if(!targets.has(b))targets.set(b,[])
    targets.get(b).push(branch)
  }
  for(const [b,inputs] of targets){
    if(inputs.length===1&&!sides.includes(inputs[0].edge.toSide))continue
    const votes={left:0,right:0,top:0,bottom:0}
    const support={...votes},depth={...votes}
    for(const p of inputs){
      p.gap=clearances(p.a,b)
      const best=sides.reduce((s,t)=>p.gap[s]>p.gap[t]?s:t)
      const pinned=sides.includes(p.edge.toSide)
      const preferred=pinned?p.wire.toSide:best
      if(p.gap[preferred]>=16)votes[preferred]++
      p.choices=sides.filter(s=>p.gap[s]>=16&&(pinned?s===preferred:p.gap[s]*2>=p.gap[preferred]))
      for(const side of p.choices){
        support[side]++
        depth[side]+=p.gap[side]
      }
    }
    // Keep tall input columns or wide input rows together even when the
    // outermost branch is much farther away along the other axis.
    const aligned=sides.find(s=>{
      if(!votes[s])return false
      const gaps=inputs.map(p=>p.gap[s]),min=Math.min(...gaps)
      return min>=16&&Math.max(...gaps)-min<=16
    })
    const groups=new Map()
    for(const p of inputs){
      const {edge,wire,gap,choices}=p
      const pinned=sides.includes(edge.toSide)
      // A diagonal wire can join an existing bank if there is room for
      // both stubs. Avoid pulling distant vertical inputs around a corner.
      const join=aligned??choices.filter(s=>votes[s]&&support[s]>1)
        .sort((s,t)=>support[t]-support[s]||votes[t]-votes[s]||depth[t]-depth[s])[0]
      if(!pinned&&join)wire.toSide=join
      if((pinned||join)&&gap[wire.toSide]>=16&&!sides.includes(edge.fromSide))
        wire.fromSide=opposite[wire.toSide]
      if(!groups.has(wire.toSide))groups.set(wire.toSide,[])
      groups.get(wire.toSide).push(p)
    }
    for(const [side,list] of groups)if(list.length>1)spaceInputs(b,side,list,pivots)
  }
  return pivots
}

function spaceInputs(b,side,list,pivots){
  const h=horizontal(side),length=h?b.height:b.width
  const center=n=>h?n.y+n.height/2:n.x+n.width/2
  list.sort((p,q)=>center(p.a)-center(q.a)||String(p.wire.id).localeCompare(String(q.wire.id)))
  // Respect imported pins. A repeated default offset is not a unique pin.
  const valid=p=>Number.isFinite(p)&&p>=0&&p<=1
  const counts=new Map()
  for(const {wire:{moyuToOffset:r}} of list)if(valid(r))counts.set(r,(counts.get(r)||0)+1)
  const fixed=[...counts.keys()].filter(r=>counts.get(r)===1)
  const pad=Math.min(15,length*.2)/length
  const step=Math.min(28/length,(1-2*pad)/(list.length-1))
  const slots=list.map((_,i)=>.5+(i-(list.length-1)/2)*step)
    .filter(r=>fixed.every(f=>Math.abs(f-r)>=step*.49))
  // Remove tiny doglegs by shifting the entire row of automatic ports
  // together when one input is already nearly aligned.
  const start=h?b.y:b.x
  const shifts=fixed.length?[]:list.map(({a},i)=>(center(a)-start)/length-slots[i])
  const shift=shifts.find(v=>Math.abs(v)*length<=5&&slots[0]+v>=pad&&slots.at(-1)+v<=1-pad)??0
  let slot=0
  for(const {wire} of list){
    if(counts.get(wire.moyuToOffset)!==1)wire.moyuToOffset=slots[slot++]+shift
  }
  const sorted=list.map(({wire})=>wire).sort((p,q)=>p.moyuToOffset-q.moyuToOffset)
  for(let i=1;i<sorted.length;i++){
    const left=sorted[i-1],right=sorted[i]
    const spacing=length*(right.moyuToOffset-left.moyuToOffset)
    left.arrowLimit=Math.min(left.arrowLimit??Infinity,spacing)
    right.arrowLimit=spacing
  }

  // Stagger the bends of parallel wires. Outside branches turn nearer
  // the gate, avoiding shared vertical runs that look like junctions.
  const facing=list.filter(p=>p.wire.fromSide===opposite[side]&&p.gap[side]>=32)
  if(facing.length<2)return
  const gap=Math.min(...facing.map(p=>p.gap[side]))
  const edge=h?b.x+(side==='right'?b.width:0):b.y+(side==='bottom'?b.height:0)
  const sign=side==='right'||side==='bottom'?1:-1
  const stride=Math.min(16,(gap-28)/(facing.length-1))
  for(const [i,p] of facing.entries()){
    const rank=center(p.a)<center(b)+length*(p.wire.moyuToOffset-.5)?i:facing.length-1-i
    pivots.set(p.wire.id,edge+sign*(gap/2+(rank-(facing.length-1)/2)*stride))
  }
}
