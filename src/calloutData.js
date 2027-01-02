import {isMarkColor as color,markStyle} from './markStyle.js'

// Offsets are UTF-16 offsets in the LF-normalized Markdown body. Keep the
// metadata out of the editing surface, and never reconstruct prose from HTML.
export const CALL_OUT_MARKER='<!--frock:callouts:v1 '
const context=24
const range=r=>Number.isSafeInteger(r?.from)&&Number.isSafeInteger(r?.to)&&0<=r.from&&r.from<r.to
const anchor=r=>range(r)&&typeof r.quote==='string'&&r.quote.length===r.to-r.from&&
  [r.before,r.after].every(x=>typeof x==='string'&&x.length<=context)
const point=p=>Number.isSafeInteger(p?.pos)&&p.pos>=0&&(p.side===1||p.side===-1)&&
  [p.dx,p.dy].every(x=>Number.isFinite(x)&&Math.abs(x)<=100000)&&
  [p.before,p.after].every(x=>typeof x==='string'&&x.length<=context)
export const isPointMark=item=>item.kind==='question'||item.kind==='textFrame'
function valid(item,length){
  if(typeof item?.id!=='string'||!/^[a-zA-Z0-9_-]{1,96}$/.test(item.id)||!color(item.stroke))return false
  if(isPointMark(item))return item.orphan==null&&item.target==null&&
    [item.start,item.end].every(p=>point(p)&&p.pos<=length)
  return anchor(item)&&['box','wave','underline'].includes(item.kind)&&color(item.fill)&&typeof item.text==='string'&&
    ['left','center','right'].includes(item.align)&&(item.target==null||anchor(item.target))&&
    (item.kind!=='underline'||(!item.text&&item.target==null))&&
    (item.orphan===true||item.orphan===undefined&&item.to<=length&&(!item.target||item.target.to<=length))
}
const overlap=(a,b)=>a.from<b.to&&b.from<a.to
export function overlapsCallout(items,r,ignoreId){
  return items.some(item=>!isPointMark(item)&&!item.orphan&&item.id!==ignoreId&&
    (overlap(r,item)||item.target&&overlap(r,item.target)))
}

function style({id,kind,stroke,fill,text,align}){
  return {id,kind,stroke,fill,text,align}
}
function capture(body,{from,to}){
  return {from,to,quote:body.slice(from,to),before:body.slice(Math.max(0,from-context),from),after:body.slice(to,to+context)}
}
// Resolve references independently of drawing order. A dock is optional:
// retain the text anchor if the frame was deleted or its reference is invalid.
const frameIds=items=>new Set(items.filter(i=>i.kind==='textFrame').map(i=>i.id))
function mapPointMark(source,frames,map){
  const {id,kind,stroke,start,end,fitText}=source
  function endpoint(p){
    const next=map(p)
    const dock=p.dock
    if(kind==='question'&&dock&&frames.has(dock.id)&&['left','right','top','bottom'].includes(dock.edge)&&
        Number.isFinite(dock.t)&&dock.t>=0&&dock.t<=1){
      next.dock={id:dock.id,edge:dock.edge,t:dock.t}
    }
    return next
  }
  const item={id,kind,stroke,start:endpoint(start),end:endpoint(end)}
  const {dashed,direction}=markStyle(source)
  if(dashed)item.dashed=true
  if(direction!=='forward')item.direction=direction
  // The selected text may have been removed. Keep a draggable free frame
  // rather than attaching the box to a neighboring paragraph.
  if(kind==='textFrame'&&fitText===true&&item.start.pos<item.end.pos)item.fitText=true
  return item
}
function save(body,item,frames){
  if(isPointMark(item))return mapPointMark(item,frames,({pos,side,dx,dy})=>({
    pos,side,dx,dy,before:body.slice(Math.max(0,pos-context),pos),after:body.slice(pos,pos+context)
  }))
  if(item.orphan)return item
  const result={...style(item),...capture(body,item)}
  if(item.target)result.target=capture(body,item.target)
  return result
}

// Exact quotes and context constrain re-anchoring after an external edit.
// Never resolve a repeated phrase just because one copy is nearer the offset.
function relocate(body,saved,sameLength){
  const {from,to,quote,before,after}=saved
  if(sameLength&&body.slice(from,to)===quote&&body.slice(Math.max(0,from-context),from)===before&&
     body.slice(to,to+context)===after)return {from,to}
  let best=null,score=0
  for(let pos=body.indexOf(quote);pos!==-1;pos=body.indexOf(quote,pos+1)){
    const end=pos+quote.length
    const left=before.length>0&&body.slice(Math.max(0,pos-before.length),pos)===before
    const right=after.length>0&&body.slice(end,end+after.length)===after
    if(!left&&!right&&(before||after))continue
    const rank=1+Number(left)+Number(right)
    if(rank>score){best={from:pos,to:end};score=rank}
    else if(rank===score)best=null
  }
  return best
}

// Unlike a marked phrase, an endpoint can sit on a blank line or in the
// margin of an empty document. Relocate by unique text on either side of
// the caret. If that context is gone, keep the free line editable in bounds.
function restorePoint(body,{pos,side,dx,dy,before,after},sameLength){
  function locate(text,offset){
    if(!text)return
    const index=body.indexOf(text)
    if(index>=0&&body.indexOf(text,index+1)<0)return index+offset
  }
  if(!sameLength||body.slice(Math.max(0,pos-before.length),pos)!==before||body.slice(pos,pos+after.length)!==after){
    const left=()=>locate(before,before.length),right=()=>locate(after,0)
    pos=locate(before+after,before.length)??(side<0?left()??right():right()??left())??Math.min(pos,body.length)
  }
  return {pos,side,dx,dy}
}

export function readCallouts(raw){
  const source=raw.replace(/\r\n?/g,'\n')
  const plain={body:source,items:[]}
  const start=source.lastIndexOf('\n\n'+CALL_OUT_MARKER)
  if(start<0)return plain
  const suffix=source.slice(start+2+CALL_OUT_MARKER.length)
  if(!/^[^\n<>]+ -->\n?$/.test(suffix))return plain
  let data
  try{data=JSON.parse(suffix.slice(0,suffix.lastIndexOf(' -->')))}catch{return plain}
  // Unknown, incomplete, or damaged metadata must remain editable as text.
  if(!Number.isSafeInteger(data?.length)||data.length<0||!Array.isArray(data.items)||
     !data.items.length||!data.items.every(item=>valid(item,data.length))||
     new Set(data.items.map(i=>i.id)).size!==data.items.length)return plain
  const body=source.slice(0,start)
  const items=[]
  const frames=frameIds(data.items)
  for(const saved of data.items){
    if(isPointMark(saved)){
      items.push(mapPointMark(saved,frames,p=>restorePoint(body,p,data.length===body.length)))
      continue
    }
    if(saved.orphan){items.push(saved);continue}
    const src=relocate(body,saved,data.length===body.length)
    const target=saved.target&&relocate(body,saved.target,data.length===body.length)
    if(!src||overlapsCallout(items,src)||saved.target&&(!target||overlap(src,target)||overlapsCallout(items,target))){
      items.push({...saved,orphan:true})
      continue
    }
    items.push({...style(saved),...src,...(target?{target}:{})})
  }
  return {body,items}
}

// Leave all original line endings alone when only the annotation changed.
export function writeCallouts(body,items,originalRaw=''){
  const eol=originalRaw.match(/\r\n?|\n/)?.[0]||'\n'
  let raw=body
  if(originalRaw.includes('\r')){
    const prior=originalRaw.lastIndexOf(CALL_OUT_MARKER)
    const prefix=prior>=0?originalRaw.slice(0,prior).replace(/(?:\r\n?|\n){2}$/,''):originalRaw
    if(prefix.replace(/\r\n?/g,'\n')===body)raw=prefix
    else if(originalRaw.replace(/\r\n?/g,'\n')===body)raw=originalRaw
    else raw=body.replaceAll('\n',eol)
  }
  if(!items.length)return raw
  const frames=frameIds(items)
  const data={length:body.length,items:items.map(item=>save(body,item,frames))}
  // Raw HTML and doubled hyphens are unsafe inside HTML comments. Use JSON
  // escapes, so users can still inspect or recover the annotation in any editor.
  const json=JSON.stringify(data).replaceAll('<','\\u003c').replaceAll('>','\\u003e').replaceAll('--','\\u002d\\u002d')
  // A final lone CR in a mixed file must not absorb the first separator.
  const gap=raw.endsWith('\r')&&eol==='\n'?'\r\n':eol
  return raw+gap+gap+CALL_OUT_MARKER+json+' -->'+eol
}

function mapRange(r,changes,newDoc,oldDoc){
  const from=changes.mapPos(r.from,1),to=changes.mapPos(r.to,-1)
  if(from<to)return {from,to}
  if(!oldDoc)return null
  // Commands such as wrapping an entire line in Markdown may replace the
  // surrounding text. Search only inside that replacement, never elsewhere.
  const start=changes.mapPos(r.from,-1),end=changes.mapPos(r.to,1)
  if(end-start<r.to-r.from)return null
  const inserted=newDoc.sliceString(start,end),quote=oldDoc.sliceString(r.from,r.to)
  const at=inserted.indexOf(quote)
  if(at<0||inserted.lastIndexOf(quote)!==at)return null
  return {from:start+at,to:start+at+quote.length}
}
export function mapCallouts(items,changes,newDoc,oldDoc){
  if(!items.length||changes.empty)return items
  const mapped=[]
  const frames=frameIds(items)
  for(const item of items){
    if(isPointMark(item)){
      const next=mapPointMark(item,frames,({pos,side,dx,dy})=>({pos:changes.mapPos(pos,side),side,dx,dy}))
      // Formatting a whole paragraph may invert the endpoints even when
      // the selected words are still present in the replacement.
      if(item.kind==='textFrame'&&item.fitText===true&&!next.fitText){
        const range=mapRange({from:item.start.pos,to:item.end.pos},changes,newDoc,oldDoc)
        if(range){
          next.start.pos=range.from
          next.end.pos=range.to
          next.fitText=true
        }
      }
      mapped.push(next)
      continue
    }
    if(item.orphan){mapped.push(item);continue}
    const src=mapRange(item,changes,newDoc,oldDoc)
    const target=item.target&&mapRange(item.target,changes,newDoc,oldDoc)
    if(src&&!overlapsCallout(mapped,src)&&(!item.target||target&&!overlap(src,target)&&!overlapsCallout(mapped,target)))
      mapped.push({...item,...src,...(target?{target}:{})})
  }
  return mapped
}
