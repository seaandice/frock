import {t as loc,useLanguage} from './i18n.js'
import {useLayoutEffect,useMemo,useRef,useState} from 'react'
import {clipboardImage,documentImages,markdownImages,pasteFiles,transferFiles} from './imageFiles'
import './NoteImages.css'

// WebKit does not expose text nodes inside a textarea. Hit-test against a
// temporary mirror with the same wrapping and scroll offset on a source drop.
export function sourcePosition(field,point){
  if(!point)return field.selectionEnd
  const mirror=document.createElement('div')
  const style=getComputedStyle(field)
  for(const key of ['font','fontSize','fontFamily','fontWeight','letterSpacing','lineHeight','tabSize','padding','textAlign','direction']){
    mirror.style[key]=style[key]
  }
  const box=field.getBoundingClientRect()
  Object.assign(mirror.style,{position:'fixed',inset:'auto',left:box.left+'px',top:box.top+'px',
    zIndex:'2147483647',opacity:'0',whiteSpace:'pre-wrap',overflowWrap:'anywhere',overflow:'hidden',
    width:field.clientWidth+'px',height:field.clientHeight+'px',boxSizing:'border-box',
    transformOrigin:'0 0',transform:'scale('+(box.width/(field.offsetWidth||box.width))+')'})
  mirror.textContent=field.value+'\u200b'
  document.body.append(mirror)
  try{
    mirror.scrollTop=field.scrollTop
    mirror.scrollLeft=field.scrollLeft
    const caret=document.caretPositionFromPoint?.(point.x,point.y)
    const range=!caret&&document.caretRangeFromPoint?.(point.x,point.y)
    if((caret?.offsetNode||range?.startContainer)===mirror.firstChild)
      return Math.min(field.value.length,caret?.offset??range.startOffset)
    return field.selectionEnd
  }finally{mirror.remove()}
}

function sourceTarget(field,point,change){
  if(!field||field.readOnly)return null
  const pos=sourcePosition(field,point),value=field.value
  return items=>{
    if(!field.isConnected||field.value!==value||field.readOnly)return false
    field.focus({preventScroll:true})
    field.setSelectionRange(pos,pos)
    const insert=markdownImages(items)
    if(!document.execCommand('insertText',false,insert)){
      field.setRangeText(insert,pos,pos,'end')
      change(field.value)
    }
    return true
  }
}

const hasFiles=e=>Array.from(e.dataTransfer.types).includes('Files')
const excluded=e=>e.target.closest('dialog,.ic-board,.markdown-embedded-document,.markdown-canvas-picker,.cm-panels,.cm-search,.cell-preview,.markdown-web-preview,.diagram-ai-dialog,.callout-dialog')
const writingTarget=el=>el?.closest('.cm-content,.inline-cell-input,.markdown-source,.ProseMirror[contenteditable=true],.moge-layout')&&
  !el.closest('input,select,button,textarea:not(.markdown-source,.inline-cell-input)')
function hideDrop(host,caret){
  delete host.dataset.pictureDrop
  if(caret)caret.hidden=true
}

export function useImageInsertion({desktop,root,path,pane,editor,sourceMode,change,busy}){
  useLanguage()
  const images=useMemo(()=>documentImages(desktop,root,path),[desktop,root,path])
  const [pending,setPending]=useState(false)
  // Keep image errors visible even if a pending text autosave finishes.
  const [issue,setIssue]=useState(null)
  const notice=text=>setIssue(text?{images,text}:null)
  const current=useRef(null),input=useRef(null),caret=useRef(null),picker=useRef(null),running=useRef(false)
  useLayoutEffect(()=>{
    current.current=images
    return ()=>{current.current=null;picker.current=null}
  },[images])
  function destination(point=null){
    if(!path)return null
    if(busy||running.current){
      notice(loc('正在处理上一项操作，请稍后再插入图片。','Another operation is in progress. Try inserting the image again in a moment.'))
      return null
    }
    const insert=sourceMode?sourceTarget(pane.current?.querySelector('.markdown-source'),point,change)
      :editor.current?.imageTarget(point)
    if(!insert)notice(loc('请先把光标放到正文、标题或表格的文字中。','Place the cursor in a paragraph, heading or table cell first.'))
    return insert
  }
  async function put(files,insert){
    if(!insert||!files.length||running.current)return
    running.current=true
    setPending(true)
    notice('')
    try{
      const items=await images.save(files)
      if(current.current!==images)return
      if(!insert(items))notice(loc('插入位置已改变，图片已保存在 assets 中。请在新位置重新插入。','The insertion point changed. The image is in assets. Insert it again at the new position.'))
    }catch(e){
      if(current.current===images)notice(e.message||loc('图片保存失败，正文未更改。','Could not save the image. Your text is unchanged.'))
    }finally{
      running.current=false
      setPending(false)
    }
  }
  function pick(){
    picker.current=destination()
    if(!picker.current||!input.current)return
    input.current.value=''
    input.current.click()
  }
  function chosen(e){
    const files=Array.from(e.target.files)
    const insert=picker.current
    picker.current=null
    e.target.value=''
    put(files,insert)
  }
  // Keep the caret in the active split pane while macOS resolves a screenshot
  // or a group of Finder files. Discard stale replies after navigating away.
  useLayoutEffect(()=>{
    const host=pane.current
    if(!host||!path)return
    function prepare(e){
      if(!writingTarget(e.target)||excluded(e)||!e.detail)return
      const insert=destination()
      e.detail.receive=payload=>{
        if(!insert||current.current!==images||!host.isConnected)return
        if(payload.error){
          notice(payload.error==='tooLarge'?
            loc('图片过大或数量过多，请分批粘贴。单张不超过 20 MB，每次最多 16 张、合计 48 MB。','Paste smaller batches of up to 16 images, 20 MB each and 48 MB total.'):
            payload.error==='invalid'?loc('无法识别这张图片，请复制本地图片或截图。','Unrecognized image. Copy a local picture or screenshot.'):
            loc('无法读取剪贴板图片，请重新复制并粘贴。','Could not read the clipboard image. Copy and paste it again.'))
          return
        }
        try{put(payload.images.map(clipboardImage),insert)}catch(error){notice(error.message)}
      }
    }
    host.addEventListener('frock-image-target',prepare)
    return ()=>host.removeEventListener('frock-image-target',prepare)
  })
  const events={
    onPasteCapture(e){
      if(excluded(e)||!writingTarget(e.target))return
      const files=pasteFiles(e.clipboardData)
      if(!files.length)return
      e.preventDefault()
      e.stopPropagation()
      put(files,destination())
    },
    onDragOverCapture(e){
      if(excluded(e)||!hasFiles(e))return
      e.preventDefault()
      e.stopPropagation()
      e.dataTransfer.dropEffect=busy||pending?'none':'copy'
      e.currentTarget.dataset.pictureDrop='true'
      const bar=caret.current
      if(!bar)return
      const range=document.caretRangeFromPoint?.(e.clientX,e.clientY)
      const box=range?.getBoundingClientRect()
      bar.hidden=!box?.height||!e.currentTarget.contains(range.startContainer)
      if(!bar.hidden)Object.assign(bar.style,{left:box.left+'px',top:box.top+'px',height:Math.min(box.height,28)+'px'})
    },
    onDragLeaveCapture(e){
      if(!e.currentTarget.contains(e.relatedTarget))hideDrop(e.currentTarget,caret.current)
    },
    onDropCapture(e){
      hideDrop(e.currentTarget,caret.current)
      if(excluded(e)||!hasFiles(e))return
      e.preventDefault()
      e.stopPropagation()
      const files=transferFiles(e.dataTransfer)
      if(!files.length){notice(loc('请拖入 PNG、JPEG、GIF、WebP、AVIF 或 BMP 图片。','Drop a PNG, JPEG, GIF, WebP, AVIF or BMP image here.'));return}
      put(files,destination({x:e.clientX,y:e.clientY}))
    }
  }
  return {images,pending,events,pick,input,chosen,caret,
    issue:issue?.images===images?issue.text:'',dismiss:()=>setIssue(null)}
}
