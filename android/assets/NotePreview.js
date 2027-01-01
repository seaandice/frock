'use strict'
const $ = id => document.getElementById(id)
const text = value => typeof value === 'string' ? value : ''
const clip = (v,min,max) => Math.max(min, Math.min(max,v))
function element(parent,tag,value) {
  const item=document.createElement(tag)
  if (value != null) item.textContent=value
  parent.appendChild(item)
  return item
}

// Never pass token tags, attributes, links, raw HTML, or image URLs into a
// browser parser. The only values coming from the note are text nodes.
const markdown=window.markdownit({html:false,linkify:false,typographer:false,maxNesting:24})
const tags=new Set(['p','h1','h2','h3','h4','h5','h6','strong','em','s','blockquote','ul','ol','li',
  'table','thead','tbody','tr','th','td'])
function prose(root,raw) {
  let budget=48000
  function render(parent,tokens) {
    const stack=[parent]
    for (const token of tokens) {
      if (--budget<0) throw new Error('large')
      const target=stack[stack.length-1]
      const type=token.type
      if (type==='inline') {render(target,token.children || []);continue}
      if (token.nesting<0) {if (stack.length>1) stack.pop();continue}
      if (token.nesting>0) {
        let next=target
        if (type==='link_open') {
          next=element(target,'span')
          next.className='reference'
        } else if (!token.hidden && tags.has(token.tag)) {
          if (token.tag==='table') {
            const wrap=element(target,'div')
            wrap.className='table'
            next=element(wrap,'table')
          } else next=element(target,token.tag)
          if (token.tag==='ol') {
            const start=Number(token.attrGet('start'))
            if (Number.isInteger(start) && start>0 && start<1000000000) next.start=start
          }
          if (token.tag==='th'||token.tag==='td') {
            const align=token.attrGet('style')
            if (align==='text-align:center') next.style.textAlign='center'
            if (align==='text-align:right') next.style.textAlign='right'
          }
        }
        stack.push(next)
        continue
      }
      if (type==='softbreak'||type==='hardbreak') element(target,'br')
      else if (type==='hr') element(target,'hr')
      else if (type==='code_inline') element(target,'code',token.content)
      else if (type==='fence'||type==='code_block') element(element(target,'pre'),'code',token.content)
      else if (type==='image') element(target,'span',token.content?'图片 · '+token.content:'图片').className='attachment'
      else if (token.content) {
        const value=type==='text'&&target.tagName==='LI'&&!target.firstChild ?
          token.content.replace(/^\[([ xX])\]\s+/,(_,flag)=>flag===' '?'☐ ':'☑ ') : token.content
        target.appendChild(document.createTextNode(value))
      }
    }
  }
  const body=document.createDocumentFragment()
  try { render(body,markdown.parse(raw,{}));root.appendChild(body) }
  catch {
    element(root,'small','此内容较复杂，已切换为纯文本。')
    const plain=element(root,'div',raw)
    plain.style.whiteSpace='pre-wrap'
  }
}

const palette=['#d96b70','#e59846','#d5ae36','#329b76','#258eab','#8863c5']
function hue(value) {
  const color=text(value)
  if (/^[1-6]$/.test(color)) return palette[Number(color)-1]
  return /^#[a-fA-F0-9]{6}$/.test(color) ? color : '#477ddb'
}
function summary(body) {
  let result=''
  function collect(tokens) {
    for (const t of tokens) {
      if (t.children) collect(t.children)
      else if (t.type==='softbreak' || t.type==='hardbreak' || t.nesting<0&&t.block) result+=' '
      else if (t.content) result+=t.content
    }
  }
  try {collect(markdown.parse(body.slice(0,512),{}))}
  catch {return body.slice(0,220)}
  return result.trim().slice(0,220)
}
function cardTitle(n) {
  return text(n.moyuTitle).trim() || text(n.label).trim() ||
    (n.type==='file' ? text(n.file).split('/').pop() : '') ||
    summary(text(n.text).trim().split('\n',1)[0]).slice(0,72) ||
    (n.type==='group'?'分组':n.type==='link'?'链接':'文字卡片')
}
function cardBody(n) {
  return n.type==='file' ? text(n.file) : n.type==='link' ? text(n.url) : text(n.text)
}
function canvas(data) {
  if (!data || !Array.isArray(data.nodes) || (data.edges!=null && !Array.isArray(data.edges))) throw Error()
  if (!data.nodes.length) { $('status').textContent='这张逻辑图还没有卡片。';return }
  if (data.nodes.length>1200 || (data.edges||[]).length>5000) {
    $('status').textContent='这张逻辑图较大，请在电脑上查看。'
    return
  }
  const nodes=[],lookup=new Map()
  let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity
  for (const item of data.nodes) {
    if (!item || !text(item.id) || lookup.has(item.id)) throw Error()
    const {x,y,width,height}=item
    if (![x,y,width,height].every(v=>Number.isFinite(v)&&Math.abs(v)<=10000000) || width<=0 || height<=0) throw Error()
    const node={item,x,y,w:width,h:height,index:nodes.length+1,name:cardTitle(item),color:hue(item.color)}
    nodes.push(node)
    lookup.set(item.id,node)
    left=Math.min(left,x); top=Math.min(top,y)
    right=Math.max(right,x+width); bottom=Math.max(bottom,y+height)
  }
  const links=[]
  for (const item of data.edges||[]) {
    const from=item && lookup.get(item.fromNode),to=item && lookup.get(item.toNode)
    if (!from || !to || from===to) continue
    links.push({item,from,to})
  }

  $('status').hidden=true
  $('board').hidden=false
  const view=$('view'),wire=$('wires'),shade=$('shade'),details=$('details')
  const width=right-left,height=bottom-top
  let scale=1, fit=1, tx=0, ty=0, pending=0, active=null
  const max=3
  const px=n=>n+'px'
  const svg=tag=>{
    const el=document.createElementNS('http://www.w3.org/2000/svg',tag)
    wire.appendChild(el)
    return el
  }
  function path(color,fill) {
    const el=svg('path')
    el.setAttribute('fill',fill ? color : 'none')
    if (!fill) {
      el.setAttribute('stroke',color)
      el.setAttribute('stroke-width','1.65')
      el.setAttribute('stroke-linecap','round')
    }
    return el
  }
  for (const link of links) {
    const edge=link.item
    const color=edge.color?hue(edge.color):'var(--wire)'
    link.line=path(color,false)
    if (edge.moyuDashed===true) link.line.setAttribute('stroke-dasharray','5 4')
    if (edge.fromEnd==='arrow') link.start=path(color,true)
    if (edge.toEnd!=='none') link.end=path(color,true)
    if (text(edge.label)) {
      const label=link.label=svg('text')
      label.textContent=edge.label.length>20 ? edge.label.slice(0,19)+'…' : edge.label
      label.setAttribute('text-anchor','middle')
      label.setAttribute('fill','var(--muted)')
      label.setAttribute('stroke','var(--surface)')
      label.setAttribute('stroke-width','4')
      label.setAttribute('paint-order','stroke')
      label.setAttribute('font-size','11')
    }
  }

  function anchor(n,side,other) {
    const dx=other.x+other.w/2-(n.x+n.w/2),dy=other.y+other.h/2-(n.y+n.h/2)
    if (!['top','left','bottom','right'].includes(side)) {
      side=Math.abs(dx)>Math.abs(dy) ? dx>0?'right':'left' : dy>0?'bottom':'top'
    }
    const u=side==='left'?-1:side==='right'?1:0,v=side==='top'?-1:side==='bottom'?1:0
    return {x:tx+(n.x+n.w*(u+1)/2)*scale, y:ty+(n.y+n.h*(v+1)/2)*scale, u,v}
  }
  function arrow(el,p) {
    if (!el) return
    const size=clip(scale*14,4,9)
    const ax=p.x+size*p.u,ay=p.y+size*p.v
    el.setAttribute('d','M'+p.x+' '+p.y+' L'+(ax+p.v*size*.49)+' '+(ay+p.u*size*.49)+
      ' L'+(ax-p.v*size*.49)+' '+(ay-p.u*size*.49)+' Z')
  }
  function drawEdge(link) {
    const a=anchor(link.from,link.item.fromSide,link.to),b=anchor(link.to,link.item.toSide,link.from)
    const distance=Math.hypot(a.x-b.x,a.y-b.y)
    // A tall branch may have a narrow horizontal gap. Keep both handles
    // within that gap to avoid folding the line back across its siblings.
    const gap=a.u&&b.u ? Math.abs(a.x-b.x) : a.v&&b.v ? Math.abs(a.y-b.y) : distance
    const bend=clip(gap*.46,6,135)
    const p=a.x+a.u*bend,q=a.y+a.v*bend,r=b.x+b.u*bend,s=b.y+b.v*bend
    link.line.setAttribute('d','M'+a.x+' '+a.y+' C'+p+' '+q+' '+r+' '+s+' '+b.x+' '+b.y)
    arrow(link.start,a);arrow(link.end,b)
    if (link.label) {
      const visible=scale>=.25 && gap>=link.label.textContent.length*11+16
      link.label.setAttribute('visibility',visible?'visible':'hidden')
      if (visible) {
        link.label.setAttribute('x',(a.x+3*p+3*r+b.x)/8)
        link.label.setAttribute('y',(a.y+3*q+3*s+b.y)/8+4)
      }
    }
  }
  function centerAt(boardStart,boardEnd,screen,shift) {
    const axis=(boardEnd-boardStart)*scale
    return axis<=screen-32 ? (screen-axis)/2-boardStart*scale :
      clip(shift,screen/2-boardEnd*scale,screen/2-boardStart*scale)
  }
  function draw() {
    pending=0
    const vw=view.clientWidth,vh=view.clientHeight
    tx=centerAt(left,right,vw,tx)
    ty=centerAt(top,bottom,vh,ty)
    view.style.backgroundPosition=(tx%17)+'px '+(ty%17)+'px'
    for (const n of nodes) {
      const x=tx+n.x*scale,y=ty+n.y*scale,w=n.w*scale,h=n.h*scale
      const el=n.el
      el.hidden=x>vw+10 || y>vh+10 || x+w<-10 || y+h<-10
      if (el.hidden) continue
      const tiny=w<50 || h<30
      const compact=w<128 || h<75
      el.className=(compact?'compact ':'')+(tiny?'tiny ':'')+(active===n?'current':'')
      el.style.left=px(x);el.style.top=px(y)
      el.style.width=px(Math.max(5,w));el.style.height=px(Math.max(5,h))
      el.style.padding=px(tiny?0:compact?3:clip(14*scale,8,22))
      el.style.fontSize=px(tiny?10:clip(17*scale,12,29))
      el.style.borderRadius=px(clip(h/7,3,16))
      const heading=tiny ? w>=15&&h>=14 ? String(n.index) : '' : n.name
      if (n.heading.textContent!==heading) n.heading.textContent=heading
    }
    for (const link of links) drawEdge(link)
    $('percent').textContent=Math.max(1,Math.round(100*scale))+'%'
    $('minus').disabled=scale<=fit+.00001
    $('plus').disabled=scale>=max-.001
  }
  function redraw() {
    if (!pending) pending=requestAnimationFrame(draw)
  }
  function fitAll() {
    fit=Math.min(1,Math.max(1,view.clientWidth-34)/width,Math.max(1,view.clientHeight-62)/height)
    scale=fit; active=null
    redraw()
  }
  function zoom(factor,x,y) {
    const next=clip(scale*factor,fit,max)
    tx=x-(x-tx)*next/scale
    ty=y-(y-ty)*next/scale
    scale=next
    redraw()
  }
  function centerZoom(factor) {zoom(factor,view.clientWidth/2,view.clientHeight/2)}
  $('minus').onclick=()=>centerZoom(1/1.5)
  $('plus').onclick=()=>centerZoom(1.5)
  $('fit').onclick=fitAll

  let moved=false
  const fingers=new Map()
  function point() {
    const list=Array.from(fingers.values())
    const a=list[0],b=list[1]||a
    const rect=view.getBoundingClientRect()
    return {x:(a.x+b.x)/2-rect.left, y:(a.y+b.y)/2-rect.top, distance:Math.hypot(a.x-b.x,a.y-b.y)}
  }
  view.onpointerdown=e=>{
    if (e.button!==0) return
    if (!fingers.size) moved=false
    else moved=true
    const p={x:e.clientX,y:e.clientY}
    fingers.set(e.pointerId,{x:p.x,y:p.y,start:p})
    if (e.target.setPointerCapture) e.target.setPointerCapture(e.pointerId)
    $('hint').hidden=true
  }
  view.onpointermove=e=>{
    if (!fingers.has(e.pointerId)) return
    const before=point(),start=fingers.get(e.pointerId).start
    fingers.set(e.pointerId,{x:e.clientX,y:e.clientY,start})
    if (Math.hypot(e.clientX-start.x,e.clientY-start.y)>5) moved=true
    const after=point()
    if (before.distance>2 && after.distance>2) zoom(after.distance/before.distance,before.x,before.y)
    tx+=after.x-before.x;ty+=after.y-before.y
    redraw()
  }
  view.onpointerup=view.onpointercancel=view.onlostpointercapture=e=>{fingers.delete(e.pointerId)}
  view.addEventListener('wheel',e=>{
    e.preventDefault()
    if (e.ctrlKey) zoom(Math.exp(-e.deltaY*.01),e.clientX,e.clientY)
    else {tx-=e.deltaX;ty-=e.deltaY;redraw()}
  },{passive:false})

  function closeSheet() {shade.hidden=true}
  function row(n,caption) {
    const button=element(details,'button')
    element(button,'i').style.setProperty('--tone',n.color)
    element(button,'span',caption)
    button.onclick=()=>showCard(n)
  }
  function openSheet(title) {
    shade.hidden=false;details.textContent='';$('name').textContent=title
    $('dismiss').focus()
  }
  function showCard(n) {
    const body=cardBody(n.item)
    openSheet(n.name)
    const article=element(details,'article')
    article.className='prose'
    if (n.item.type==='text') prose(article,body)
    else if (body) element(article,'p',body)
    const files=n.item.moyuMarkdownLinks
    if (Array.isArray(files)) {
      for (const file of files) if (file && text(file.path)) element(details,'span',file.path).className='attachment'
    }
    const related=links.filter(link=>link.from===n || link.to===n)
    if (related.length) element(details,'small','关联卡片')
    for (const link of related) {
      const next=link.from===n ? link.to : link.from
      const label=text(link.item.label)
      row(next,(link.from===n?'→ ':'← ')+(label ? label+' · ' : '')+next.name)
    }
    details.scrollTop=0
    $('locate').hidden=false
    $('locate').onclick=()=>{
      closeSheet();active=n
      $('hint').hidden=true
      const vw=view.clientWidth,vh=view.clientHeight
      scale=clip(Math.min((vw-48)/n.w,(vh-48)/n.h),fit,max)
      tx=vw/2-(n.x+n.w/2)*scale
      ty=vh/2-(n.y+n.h/2)*scale
      redraw()
    }
  }
  $('dismiss').onclick=closeSheet
  shade.onclick=e=>{if (e.target===shade) closeSheet()}
  $('index').textContent='卡片 '+nodes.length
  $('index').onclick=()=>{
    openSheet('卡片目录')
    $('locate').hidden=true
    for (const n of nodes) row(n,n.index+'　'+n.name)
    details.scrollTop=0
  }
  for (const n of nodes) {
    const group=n.item.type==='group'
    const btn=n.el=element($(group?'groups':'cards'),'button')
    btn.setAttribute('aria-label',n.name)
    btn.style.setProperty('--tone',n.color)
    n.heading=element(btn,'b')
    const body=cardBody(n.item).trim()
    const brief=n.item.type==='text'?summary(body):body.slice(0,220)
    const caption=brief.startsWith(n.name)?brief.slice(n.name.length).trim():brief
    if (!group && caption) element(btn,'span',caption)
    btn.onclick=e=>{if (!moved || !e.detail) showCard(n)}
  }
  window.addEventListener('resize',fitAll)
  fitAll()
}

try {
  const raw=atob($('payload').textContent)
  $('payload').remove()
  const bytes=new Uint8Array(raw.length)
  for (let i=0;i<raw.length;i++) bytes[i]=raw.charCodeAt(i)
  const content=new TextDecoder('utf-8').decode(bytes)
  if (format==='canvas') canvas(JSON.parse(content))
  else if (content.trim()) {
    prose($('reader'),content)
    $('reader').hidden=false
    $('status').hidden=true
  } else $('status').textContent='这篇笔记还没有内容。'
} catch {
  $('board').hidden=true
  $('reader').hidden=true
  $('status').hidden=false
  $('status').textContent=format==='canvas' ? '无法显示逻辑图，请检查卡片和连线。' : '无法打开笔记。'
}

