import {t as loc} from './i18n.js'
import {requestWorkspace} from './workspaceBridge.js'
import {mathSpans} from './mathSyntax.js'

export const imageAccept='image/png,image/jpeg,image/gif,image/webp,image/avif,image/bmp'
const maxSize=20*1024*1024
const isRaster=file=>imageAccept.split(',').includes(file.type)||/\.(?:png|jpe?g|gif|webp|avif|bmp)$/i.test(file.name)

export function transferFiles(data){
  if(!data)return []
  const image=f=>f&&(isRaster(f)||f.type?.startsWith('image/'))
  const files=Array.from(data.files||[]).filter(image)
  if(files.length&&files.every(file=>file.size!==0))return files
  // Some WebKit paste events expose a placeholder FileList but valid items.
  const items=Array.from(data.items||[]).filter(item=>item.kind==='file')
    .map(item=>item.getAsFile?.()).filter(image)
  return items.length?items:files
}

export function clipboardImage({name,data}){
  const match=typeof data==='string'&&/^data:(image\/[a-z]+);base64,/i.exec(data)
  if(!match||!imageAccept.split(',').includes(match[1]))
    throw new Error(loc('剪贴板中的图片格式无法识别。','Unrecognized clipboard image format.'))
  const bytes=(data.length-match[0].length)*.75-(data.endsWith('==')?2:data.endsWith('=')?1:0)
  return {name:name||'image',type:match[1],size:bytes,encoded:data}
}

// A copied image may be represented only as a data URL inside HTML.
// Inspect an inert fragment, never resolve clipboard URLs or fetch remote images.
export function pasteFiles(data){
  const files=transferFiles(data)
  const html=data?.getData?.('text/html')||''
  if(!/<img\b/i.test(html)||(!files.length&&!html.includes('data:image/')))return files
  const template=document.createElement('template')
  template.innerHTML=html
  for(const node of template.content.querySelectorAll('style,script,title'))node.remove()
  if(template.content.textContent.replace(/\uFFFC/g,'').trim())return []
  if(files.length&&files.every(file=>file.size!==0))return files
  const images=Array.from(template.content.querySelectorAll('img'))
  if(!images.length||images.some(img=>!/^data:image\/(png|jpeg|webp|gif|avif|bmp);base64,/i.test(img.getAttribute('src'))))return []
  return images.map(img=>clipboardImage({data:img.getAttribute('src'),name:img.getAttribute('alt')||'image'}))
}

export function altFor(file){
  const stem=file.name.replace(/\.[^.]*$/,'').replace(/[\r\n[\]\\|*_`<>$~=]/g,' ').replace(/\s+/g,' ').trim()
  return !stem||/^(?:image|blob|pasted image)$/i.test(stem)?loc('图片','Image'):Array.from(stem).slice(0,72).join('')
}

export function markdownImages(items){
  return items.map(({src,alt})=>'!['+alt+']('+src+')').join('')
}

function readFile(file){
  return new Promise((resolve,reject)=>{
    const reader=new FileReader()
    reader.onload=()=>resolve(reader.result)
    reader.onerror=()=>reject(new Error(loc('无法读取图片，请检查文件是否可用。','This image could not be read. Check the file.')))
    reader.onabort=()=>reject(new Error(loc('图片读取已取消。','Image loading canceled.')))
    reader.readAsDataURL(file)
  })
}

// Scope both in-flight reads and the small preview cache to one open note.
export function documentImages(desktop,root,path){
  const pending=new Map(),cache=new Map()
  let bytes=0
  function remember(src,data){
    const limit=32*1024*1024
    if(cache.has(src)||data.length>limit)return
    while(bytes+data.length>limit||cache.size>=48){
      const first=cache.keys().next().value
      bytes-=cache.get(first).length
      cache.delete(first)
    }
    bytes+=data.length
    cache.set(src,data)
  }
  return {
    forPath:other=>documentImages(desktop,root,other),
    async load(src){
      if(!src||/^(?:[a-z][a-z\d+.-]*:|[/\\])/i.test(src))throw new Error(loc('仅预览项目内的本地图片。','Only local images in this project can be previewed.'))
      if(cache.has(src))return cache.get(src)
      if(!pending.has(src)){
        const read=requestWorkspace(desktop,'workspaceReadImage',{path,root,src})
          .then(({data})=>{remember(src,data);return data})
          .finally(()=>pending.delete(src))
        pending.set(src,read)
      }
      return pending.get(src)
    },
    async save(files){
      for(const file of files){
        if(!isRaster(file))throw new Error(loc('请选择 PNG、JPEG、GIF、WebP、AVIF 或 BMP 图片。','Choose a PNG, JPEG, GIF, WebP, AVIF or BMP image.'))
        if(!file.size||file.size>maxSize)throw new Error(loc('请选择非空且不超过 20 MB 的图片。','Choose a nonempty image up to 20 MB.'))
      }
      const items=[]
      for(const file of files){
        const data=file.encoded??await readFile(file)
        const preview=new Image()
        preview.src=data
        try{await preview.decode()}catch{throw new Error(loc('图片无法显示，请检查文件格式或内容是否完整。','Cannot display the image. Check its format and contents.'))}
        const {src}=await requestWorkspace(desktop,'workspaceSaveImage',{path,root,name:file.name,data})
        if(!src)throw new Error(loc('没有收到保存后的图片路径。','The saved image path was not returned.'))
        if(imageAccept.split(',').includes(file.type))remember(src,data)
        items.push({src,alt:altFor(file)})
      }
      return items
    }
  }
}

// Pictures have no visible text. KaTeX has both MathML and HTML copies of it.
// Skip both kinds of markup at their actual source boundaries.
export function renderedOffset(el,node,offset,raw){
  const range=document.createRange()
  range.selectNodeContents(el)
  range.setEnd(node,offset)
  const fragment=range.cloneContents()
  let pos=0,formulas
  const it=document.createTreeWalker(fragment,NodeFilter.SHOW_TEXT|NodeFilter.SHOW_ELEMENT)
  while(it.nextNode()){
    const n=it.currentNode
    if(n.nodeType===1){
      if(n.dataset?.imageEnd)pos=Math.max(pos,Number(n.dataset.imageEnd))
      if(n.dataset?.mathStart!=null){
        formulas??=new Map(mathSpans(raw).map(s=>[s.from,s.to]))
        pos=Math.max(pos,formulas.get(Number(n.dataset.mathStart))??pos)
        n.replaceChildren() // Only the cloned range, never the rendered note.
      }
      continue
    }
    for(const ch of n.data){
      const k=raw.indexOf(ch,pos)
      if(k>=0)pos=k+ch.length
    }
  }
  return Math.min(pos,raw.length)
}

export function atPoint(el,point,raw){
  const target=document.elementFromPoint(point.x,point.y)
  const formula=target?.closest('[data-math-start]')
  if(formula&&el.contains(formula)){
    const span=mathSpans(raw).find(s=>s.from===Number(formula.dataset.mathStart))
    const box=formula.getBoundingClientRect()
    if(span)return point.x<box.left+box.width/2?span.from:span.to
  }
  const image=target?.closest('[data-image-start]')
  if(image&&el.contains(image)){
    const box=image.getBoundingClientRect()
    return Number(point.x<box.left+box.width/2?image.dataset.imageStart:image.dataset.imageEnd)
  }
  const caret=document.caretPositionFromPoint?.(point.x,point.y)
  const range=!caret&&document.caretRangeFromPoint?.(point.x,point.y)
  const node=caret?.offsetNode||range?.startContainer
  if(node&&el.contains(node))return renderedOffset(el,node,caret?.offset??range.startOffset,raw)
  return raw.length
}
