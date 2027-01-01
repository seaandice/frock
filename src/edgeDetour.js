const LIMIT=72, BEND=32, CROSS=28, GAP=12

function bound(values,v,upper=false){
  let lo=0,hi=values.length
  while(lo<hi){
    const i=(lo+hi)>>1
    if(values[i]<v || (upper && values[i]===v)) lo=i+1
    else hi=i
  }
  return lo
}

// Cap the number of routing lanes, never the number of obstacles checked.
function lanes(a,b,d,boxes,tracks){
  let lo=Math.min(a,b),hi=Math.max(a,b)
  for(const r of boxes){lo=Math.min(lo,r[d]);hi=Math.max(hi,r[d+2])}
  const set=new Set([a,b,lo,hi])
  if(tracks.length) for(const v of [a,b]){set.add(v-GAP);set.add(v+GAP)}
  for(const r of boxes){
    if(set.size>=LIMIT-1) break
    set.add(r[d]);set.add(r[d+2])
  }
  for(const [p,q] of tracks){
    if(set.size>=LIMIT-1) break
    if(p[d]===q[d]){set.add(p[d]-GAP);set.add(p[d]+GAP)}
  }
  return [...set].sort((u,v)=>u-v)
}

// Entry [row, i] prices travel in either direction between axis[i] and axis[i+1].
function costs(axis,rows,d,boxes,tracks){
  const n=axis.length,out=new Float64Array(n*rows.length),t=1-d
  for(let j=0;j<rows.length;j++){
    for(let i=0;i<n-1;i++) out[j*n+i]=axis[i+1]-axis[i]
  }
  for(const r of boxes){
    const first=bound(axis,r[d],true)-1,last=bound(axis,r[d+2])
    for(let j=bound(rows,r[t],true);j<rows.length && rows[j]<r[t+2];j++){
      out.fill(Infinity,j*n+first,j*n+last)
    }
  }
  for(const [p,q] of tracks){
    if(p[t]===q[t]){
      const j=bound(rows,p[t])
      if(rows[j]!==p[t]) continue
      const lo=Math.min(p[d],q[d]),hi=Math.max(p[d],q[d])
      for(let i=Math.max(0,bound(axis,lo,true)-1);i<n-1 && axis[i]<hi;i++){
        out[j*n+i]+=8*(Math.min(hi,axis[i+1])-Math.max(lo,axis[i]))
      }
    }else{
      const lo=Math.min(p[t],q[t]),hi=Math.max(p[t],q[t])
      for(let j=bound(rows,lo,true);j<rows.length && rows[j]<hi;j++){
        const v=p[d]+(q[d]-p[d])*(rows[j]-p[t])/(q[t]-p[t])
        const i=bound(axis,v)
        if(i===n) continue
        if(i>0) out[j*n+i-1]+=axis[i]===v ? CROSS/2 : CROSS
        if(axis[i]===v && i<n-1) out[j*n+i]+=CROSS/2
      }
    }
  }
  return out
}

function push(heap,item){
  let i=heap.length
  while(i && heap[(i-1)>>1][0]>item[0]){
    heap[i]=heap[(i-1)>>1]
    i=(i-1)>>1
  }
  heap[i]=item
}

function pop(heap){
  const first=heap[0],tail=heap.pop()
  if(!heap.length) return first
  let i=0
  while(2*i+1<heap.length){
    let child=2*i+1
    if(child+1<heap.length && heap[child+1][0]<heap[child][0]) child++
    if(heap[child][0]>=tail[0]) break
    heap[i]=heap[child]
    i=child
  }
  heap[i]=tail
  return first
}

export function detour(start,end,rects=[],tracks=[]){
  const boxes=[]
  for(const {left:l,top:t,right:r,bottom:b} of rects){
    if(!(l<r && t<b)) continue
    for(const [x,y] of [start,end]) if(l<x && x<r && t<y && y<b) return null
    boxes.push([l,t,r,b])
  }
  if(boxes.length*2+8>LIMIT){
    const lo=start.map((v,d)=>Math.min(v,end[d])),hi=start.map((v,d)=>Math.max(v,end[d]))
    const distance=r=>Math.max(0,lo[0]-r[2],r[0]-hi[0])+Math.max(0,lo[1]-r[3],r[1]-hi[1])
    boxes.sort((a,b)=>distance(a)-distance(b))
  }
  const xs=lanes(start[0],end[0],0,boxes,tracks),ys=lanes(start[1],end[1],1,boxes,tracks)
  const w=xs.length,h=ys.length,horizontal=costs(xs,ys,0,boxes,tracks),vertical=costs(ys,xs,1,boxes,tracks)
  // A* keeps separate arrival costs for each axis so bends are charged correctly.
  const dist=new Float64Array(2*w*h).fill(Infinity),prev=new Int32Array(dist.length).fill(-1),heap=[]
  const begin=2*(xs.indexOf(start[0])+w*ys.indexOf(start[1]))
  for(const s of [begin,begin+1]){dist[s]=0;push(heap,[0,0,s])}
  while(heap.length){
    const [,g,s]=pop(heap)
    if(g!==dist[s]) continue
    const cell=s>>1,x=cell%w,y=Math.floor(cell/w)
    if(xs[x]===end[0] && ys[y]===end[1]){
      const result=[]
      for(let k=s;k>=0;k=prev[k]){
        const c=k>>1,p=[xs[c%w],ys[Math.floor(c/w)]],n=result.length
        if(n>1 && (result[n-2][0]===p[0] || result[n-2][1]===p[1])) result.pop()
        result.push(p)
      }
      return result.reverse()
    }
    function visit(i,j,d,cost){
      const next=2*(i+j*w)+d,total=g+cost+((s&1)===d ? 0 : BEND)
      if(total>=dist[next]) return
      dist[next]=total
      prev[next]=s
      push(heap,[total+Math.abs(xs[i]-end[0])+Math.abs(ys[j]-end[1]),total,next])
    }
    if(x>0) visit(x-1,y,0,horizontal[y*w+x-1])
    if(x<w-1) visit(x+1,y,0,horizontal[y*w+x])
    if(y>0) visit(x,y-1,1,vertical[x*h+y-1])
    if(y<h-1) visit(x,y+1,1,vertical[x*h+y])
  }
  return null
}
