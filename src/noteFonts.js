// "face" used to store only these three keys. Keep them stable for existing notes.
const presets={
  sans:'-apple-system,"PingFang SC",sans-serif',
  serif:'"Songti SC","STSong",Georgia,serif',
  mono:'Menlo,monospace'
}

function validFamily(name){
  return typeof name==='string'&&!!name.trim()&&name.length<=256&&!name.startsWith('.')&&
    !/[\p{Cc}]/u.test(name)
}
export function localFamily(face){
  const family=typeof face==='string'&&face.startsWith('local:')?face.slice(6):''
  return validFamily(family)?family:''
}
export function noteFontStack(face){
  if(typeof face==='string'&&Object.hasOwn(presets,face))return presets[face]
  const family=localFamily(face)
  // Quote as a single family even when its name contains commas or quotes.
  return family?JSON.stringify(family)+','+presets.sans:presets.sans
}

// WebKit can recognize a macOS font name yet substitute the fallback for
// all of its glyphs. A usable family keeps the same metrics across fallbacks.
export function renderedFonts(families,context){
  if(!context)return families
  function metrics(family,text,fallback){
    context.font='43px '+JSON.stringify(family)+','+fallback
    const box=context.measureText(text)
    return [box.width,box.actualBoundingBoxAscent,box.actualBoundingBoxDescent,box.actualBoundingBoxRight].join('/')
  }
  return families.filter(item=>{
    const family=item?.family
    if(!validFamily(family))return false
    if(item.chinese)return metrics(family,'笔记','"PingFang SC"')===metrics(family,'笔记','"Songti SC"')
    return metrics(family,'Aa 123','monospace')===metrics(family,'Aa 123','sans-serif')
  })
}
export function fontChoices(families,english){
  const choices=[
    {id:'sans',name:english?'System sans':'系统黑体',family:'System sans',group:0},
    {id:'serif',name:english?'Serif':'宋体',family:'Songti SC',group:0},
    {id:'mono',name:english?'Monospace':'等宽',family:'Menlo',group:0}
  ]
  const seen=new Set()
  for(const item of families){
    const family=item?.family
    if(!validFamily(family)||seen.has(family))continue
    seen.add(family)
    const localized=validFamily(item.name)?item.name:family
    choices.push({id:'local:'+family,name:english?family:localized,family,localized,group:item.chinese?1:2})
  }
  const compare=new Intl.Collator(english?'en':'zh-CN',{numeric:true}).compare
  return choices.sort((a,b)=>a.group-b.group||(a.group?compare(a.name,b.name):0))
}
const normalize=text=>text.normalize('NFKC').toLowerCase().replace(/[\s_-]/g,'')
export function filterFonts(choices,query){
  const needle=normalize(query)
  return needle?choices.filter(({name,family,localized})=>
    [name,family,localized].some(label=>label&&normalize(label).includes(needle))):choices
}
