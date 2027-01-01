// Offsets are UTF-16 offsets in the LF-normalized Markdown body. Keep the
// metadata out of the editing surface, and never reconstruct prose from HTML.
export const CALL_OUT_MARKER='<!--frock:callouts:v1 '
const context=24
const color=value=>typeof value==='string'&&/^#[a-f\d]{6}$/i.test(value)
const range=r=>Number.isSafeInteger(r?.from)&&Number.isSafeInteger(r?.to)&&0<=r.from&&r.from<r.to
const anchor=r=>range(r)&&typeof r.quote==='string'&&r.quote.length===r.to-r.from&&
  [r.before,r.after].every(x=>typeof x==='string'&&x.length<=context)
const valid=item=>anchor(item)&&typeof item.id==='string'&&/^[a-zA-Z0-9_-]{1,96}$/.test(item.id)&&
  ['box','wave'].includes(item.kind)&&color(item.stroke)&&color(item.fill)&&typeof item.text==='string'&&
  ['left','center','right'].includes(item.align)&&(item.target==null||anchor(item.target))&&
  (item.orphan===undefined||item.orphan===true)
const overlap=(a,b)=>a.from<b.to&&b.from<a.to
export function overlapsCallout(items,r,ignoreId){
  return items.some(item=>!item.orphan&&item.id!==ignoreId&&
    (overlap(r,item)||item.target&&overlap(r,item.target)))
}

function style({id,kind,stroke,fill,text,align}){
  return {id,kind,stroke,fill,text,align}
}
function capture(body,{from,to}){
  return {from,to,quote:body.slice(from,to),before:body.slice(Math.max(0,from-context),from),after:body.slice(to,to+context)}
}
function save(body,item){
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
     !data.items.length||!data.items.every(valid)||new Set(data.items.map(i=>i.id)).size!==data.items.length||
     data.items.some(i=>!i.orphan&&(i.to>data.length||i.target?.to>data.length)))return plain
  const body=source.slice(0,start)
  const items=[]
  for(const saved of data.items){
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
  const data={length:body.length,items:items.map(item=>save(body,item))}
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
  for(const item of items){
    if(item.orphan){mapped.push(item);continue}
    const src=mapRange(item,changes,newDoc,oldDoc)
    const target=item.target&&mapRange(item.target,changes,newDoc,oldDoc)
    if(src&&!overlapsCallout(mapped,src)&&(!item.target||target&&!overlap(src,target)&&!overlapsCallout(mapped,target)))
      mapped.push({...item,...src,...(target?{target}:{})})
  }
  return mapped
}
