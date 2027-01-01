import {ViewPlugin} from '@codemirror/view'

const ns='http://www.w3.org/2000/svg'
const mid=r=>(r.left+r.right)/2
const sameRow=(a,b)=>Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>Math.min(a.bottom-a.top,b.bottom-b.top)/2
const point=(x,y)=>[Math.round(x*10)/10,Math.round(y*10)/10]

// Right-angle bends softened at each corner. The final leg is vertical so the
// open arrowhead always meets the marked text or the card at a right angle.
function connector(points){
  let d='M'+points[0]
  for(let i=1;i<points.length-1;i++){
    const [x,y]=points[i],[a,b]=points[i-1],[c,f]=points[i+1]
    const radius=Math.min(7,(Math.abs(x-a)+Math.abs(y-b))/2,(Math.abs(c-x)+Math.abs(f-y))/2)
    d+='L'+point(x+Math.sign(a-x)*radius,y+Math.sign(b-y)*radius)
    d+='Q'+point(x,y)+' '+point(x+Math.sign(c-x)*radius,y+Math.sign(f-y)*radius)
  }
  const [x,y]=points.at(-1),dir=Math.sign(y-points.at(-2)[1])
  return d+'L'+point(x,y)+'M'+point(x-3,y-dir*4.5)+'L'+point(x,y)+'L'+point(x+3,y-dir*4.5)
}

export function calloutPath(sources,targets,note,width,gutter){
  if(!sources.length||!targets.length)return ''
  const down=targets[0].top>=sources[0].top||sameRow(sources[0],targets[0])
  const a=down?sources.at(-1):sources[0], b=down?targets[0]:targets.at(-1)
  const x=mid(a), gap=down?b.top-a.bottom:a.top-b.bottom
  if(!note&&sameRow(a,b)){
    const y=Math.min(a.top,b.top)-9
    return connector([[x,a.top-2],[x,y],[mid(b),y],[mid(b),b.top-2]])
  }
  // Aim for the near side of a wide note, with room for its rounded corners.
  const inset=Math.min(26,(b.right-b.left)/3)
  const tx=note?Math.max(b.left+inset,Math.min(b.right-inset,x*.7+mid(b)*.3)):mid(b)
  const sign=down?1:-1
  const from=(down?a.bottom:a.top)+sign*3, to=(down?b.top:b.bottom)-sign*2
  if(gap>=18&&gap<=(note?76:30)){
    const half=(from+to)/2
    return connector([point(x,from),point(x,half),point(tx,half),point(tx,to)])
  }
  // Take a page margin for distant paragraphs. If the two lines are adjacent
  // there isn't enough space between them for a turn, so use the outer edges.
  const left=x+tx<width, lane=left?-gutter:width+gutter
  const tight=gap<18, dir=tight?-sign:sign
  const start=tight?(down?a.top-2:a.bottom+3):from
  const end=tight?(down?b.bottom+2:b.top-2):to
  const y1=start+dir*5, y2=end-dir*(note?13:7)
  return connector([[x,start],[x,y1],[lane,y1],[lane,y2],[tx,y2],[tx,end]].map(([x,y])=>point(x,y)))
}

// Marks may be split at Markdown token boundaries, bidi runs and soft wraps.
// Keep each visual row separate instead of taking a bounding box over the page.
function appendRects(list,el,base,scale){
  for(const box of el.getClientRects()){
    if(!box.width||!box.height)continue
    const r={left:(box.left-base.left)/scale,right:(box.right-base.left)/scale,
      top:(box.top-base.top)/scale,bottom:(box.bottom-base.top)/scale}
    const last=list.at(-1)
    if(last&&sameRow(last,r)){
      last.left=Math.min(last.left,r.left)
      last.right=Math.max(last.right,r.right)
      last.top=Math.min(last.top,r.top)
      last.bottom=Math.max(last.bottom,r.bottom)
    }else list.push(r)
  }
}

function measure(view,svg){
  const marks=view.contentDOM.querySelectorAll('.frock-source[data-callout],.frock-target[data-callout]')
  if(!marks.length)return []
  // A fixed 100-unit SVG ruler accounts for WebKit CSS zoom without rounding
  // the editor width or assuming that the content and viewport use one scale.
  const base=svg.getBoundingClientRect(),scale=base.width/100
  if(!scale)return []
  const width=view.dom.getBoundingClientRect().width/scale
  const padding=parseFloat(getComputedStyle(view.dom.parentElement).paddingRight)||12
  const pairs=new Map(),lines=[]
  for(const el of marks){
    const id=el.dataset.callout
    if(!pairs.has(id))pairs.set(id,{sources:[],targets:[]})
    const pair=pairs.get(id)
    if(el.classList.contains('frock-source')){
      pair.color??=getComputedStyle(el).getPropertyValue('--co-stroke').trim()
      appendRects(pair.sources,el,base,scale)
    }else{
      pair.note=el.classList.contains('frock-note')
      appendRects(pair.targets,el,base,scale)
    }
  }
  for(const [id,{sources,targets,color,note}] of pairs){
    const lane=(id.charCodeAt(id.length-1)||0)%3
    const gutter=Math.min(Math.max(4,padding-4),11+lane*5)
    const d=calloutPath(sources,targets,note,width,gutter)
    if(d)lines.push({id,d,color:/^#[0-9a-f]{6}$/i.test(color)?color:'#4777c3'})
  }
  return lines
}

export const calloutArrows=ViewPlugin.fromClass(class {
  constructor(view){
    const svg=this.svg=view.dom.ownerDocument.createElementNS(ns,'svg')
    svg.setAttribute('class','frock-callout-arrows')
    svg.setAttribute('aria-hidden','true')
    svg.style.cssText='position:absolute;left:0;top:0;width:100px;height:1px;overflow:visible;pointer-events:none;z-index:1'
    svg.setAttribute('fill','none')
    svg.setAttribute('stroke-width','1.7')
    svg.setAttribute('stroke-linecap','round')
    svg.setAttribute('stroke-linejoin','round')
    view.dom.appendChild(svg)
    this.request={read:v=>svg.isConnected?measure(v,svg):[],write:lines=>this.draw(lines)}
    this.refresh=()=>view.requestMeasure(this.request)
    this.fonts=svg.ownerDocument.fonts
    this.fonts?.addEventListener('loadingdone',this.refresh)
    this.refresh()
  }
  update(u){
    if(u.geometryChanged||u.viewportChanged||u.transactions.some(tr=>tr.reconfigured))this.refresh()
  }
  docViewUpdate(){this.refresh()}
  draw(lines){
    const svg=this.svg
    if(!lines.length&&!svg.childElementCount)return
    for(const [i,{id,d,color}] of lines.entries()){
      const path=svg.children[i]||svg.appendChild(svg.ownerDocument.createElementNS(ns,'path'))
      if(path.getAttribute('d')!==d)path.setAttribute('d',d)
      if(path.getAttribute('stroke')!==color)path.setAttribute('stroke',color)
      if(path.dataset.callout!==id)path.dataset.callout=id
    }
    while(svg.children.length>lines.length)svg.lastChild.remove()
  }
  destroy(){
    this.fonts?.removeEventListener('loadingdone',this.refresh)
    this.svg.remove()
  }
})
