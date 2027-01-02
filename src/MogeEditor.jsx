import {t as loc,useLanguage} from './i18n.js'
import {renderedOffset as offsetInBlock,atPoint,markdownImages} from './imageFiles'
import {HeadingIndex} from './HeadingIndex'
import ProseInput from './ProseInput'
import {EditorView} from '@codemirror/view'
import {formatRange,lineBreak,inputText,sourceOffset} from './writing'
import FencedEditor from './FencedEditor'
import {codeFoldKey} from './codeFolds'
import MermaidDiagram from './MermaidDiagram'
import {isMermaid} from './mermaidSource'
import {useState,useRef,useImperativeHandle,useLayoutEffect,useMemo} from 'react'
import Render from './NoteContents'
import {blocks,serialize,fencedCode,fenceSuffix,codeInsertion,proseSpans,classicMathBreak} from './mogeText'
import {mathSpans} from './mathSyntax'
import MogeTable from './MogeTable'
import {classicDraft,classicOpener} from './classicFence.js'
import {bindings,fromEvent} from './shortcuts'
import {classicTableRemoval} from './tableRemoval'
import {trackSurface} from './readingPosition'
import './Moge.css'

function applyEdit(view,{from,to,insert,anchor,head}){
  view.dispatch({changes:{from,to,insert},selection:{anchor,head},userEvent:'input',scrollIntoView:true})
  view.focus()
}

function spacing(side,before){
  if(!side.trim())return ''
  const lines=side.match(before?/(?:\r?\n)*$/:/^(?:\r?\n)*/)[0]
  return '\n'.repeat(Math.max(0,2-inputText(lines).length))
}
function gap(left,right,body){
  return spacing(left,true)+body+spacing(right,false)
}

export default function MogeEditor({ref,text,onChange,owner,fileKey,desktop,images,readOnly,openChild,openLink,outline,focusMode,typewriter}){
  useLanguage()
  const root=useRef(null),input=useRef(null),caret=useRef(text?null:[0,0]),tableAt=useRef(null)
  const latest=useRef(text),imageBookmark=useRef(null)
  useLayoutEffect(()=>{latest.current=text},[text])
  const [editing,edit]=useState(()=>text?null:{key:'end',original:'',start:0,end:0,blank:true,insertAt:0,initial:''})
  const source=editing?.original??text
  const list=useMemo(()=>blocks(source),[source])
  const pristine=editing?.blank&&text===editing.initial
  const rawValue=editing&&!pristine?text.slice(editing.start,text.length-(source.length-editing.end)):''

  const current=editing?.closing?
    rawValue.slice(0,editing.closingAt)+rawValue.slice(editing.closingAt+editing.closing.length):rawValue
  const prose=editing?.code?'':inputText(current)
  const activeFence=editing?.code&&(fencedCode(current)||editing.code)
  const offset=n=>editing&&n>=editing.end?n+text.length-source.length:n
  // Classic mode keeps history inside each editable field. A table removal
  // sits between fields, so only handle undo while this document is focused.
  const removals=useRef(null)
  useLayoutEffect(()=>{
    const stack=removals.current
    if(!stack)return
    if(stack.text!==text||stack.fileKey!==fileKey){removals.current=null;return}
    const history=e=>{
      if(readOnly||stack.text!==text||e.defaultPrevented||document.activeElement!==root.current)return
      const combo=e.type==='keydown'?fromEvent(e):null
      const command=combo===null?e.detail:combo&&(
        combo===bindings().undo?'undo':combo===bindings().redo?'redo':null)
      if(command!=='undo'&&command!=='redo')return
      const change=stack[command].pop()
      if(!change)return
      e.preventDefault()
      const {from,removed}=change
      const back=command==='undo'
      stack[back?'redo':'undo'].push(change)
      stack.text=text.slice(0,from)+(back?removed+text.slice(from):text.slice(from+removed.length))
      onChange(stack.text)
    }
    window.addEventListener('studio-history-key',history)
    window.addEventListener('keydown',history)
    return ()=>{
      window.removeEventListener('studio-history-key',history)
      window.removeEventListener('keydown',history)
    }
  },[fileKey,text,onChange,readOnly])
  function removeTable(block){
    if(readOnly||input.current?.composing||latest.current!==text)return false
    const range=classicTableRemoval(text,offset(block.start),block)
    if(!range)return false
    const {from,to}=range
    const undo=removals.current?.undo??[]
    undo.push({from,removed:text.slice(from,to)})
    const next=text.slice(0,from)+text.slice(to)
    removals.current={fileKey,text:next,undo,redo:[]}
    edit(null)
    root.current.focus({preventScroll:true})
    onChange(next)
    return true
  }
  function blurField(e){
    if(e.target!==input.current?.contentDOM)return
    if(!e.relatedTarget?.closest('.moge')||e.relatedTarget.closest('.cm-content'))finish()
  }
  function update(value,transaction){
    const left=source.slice(0,editing.start),right=source.slice(editing.end)
    const at=transaction&&editing.closingAt!=null?
      transaction.changes.mapPos(editing.closingAt,1):transaction?.state.selection.main.head
    const {raw,closing,closingAt}=classicDraft(value,at)
    if(closing!==editing.closing||closingAt!==editing.closingAt)edit({...editing,closing,closingAt})
    onChange(editing.blank&&!value?editing.initial:left+raw+right)
  }
  function begin(key,start,end,raw,position,level){
    if(readOnly)return
    const a=offset(start),b=offset(end)
    const empty=start===end
    let boundary=''
    if(empty&&a===text.length){
      const last=blocks(text).at(-1)
      const fence=last?.type==='code'&&fencedCode(last.raw)
      if(fence&&!fence.closed)boundary=(text.endsWith('\n')?'':'\n')+fence.marker+'\n\n'
    }
    const prefix=boundary||(empty?spacing(text.slice(0,a),true):'')
    const suffix=empty?spacing(text.slice(b),false):''
    const original=text.slice(0,a)+prefix+raw+suffix+text.slice(b)
    // The previous field may have created or removed blocks before this one.
    if(editing&&text!==source&&key!=='end'){
      const index=blocks(original).findIndex(block=>empty?(block.markerStart??block.start)===a+prefix.length+suffix.length:block.start===a)
      if(index>=0)key=(empty?'g':'b')+index
    }
    const pos=inputText(raw.slice(0,position)).length
    caret.current=[pos,pos]
    edit({key,original,insertAt:a,start:a+prefix.length,end:a+prefix.length+raw.length,level,blank:empty,initial:text})
    if(raw&&original!==text)onChange(original)
  }
  function continueBelow(end=offset(editing.end),documentText=text){
    const parsed=blocks(documentText)
    const idx=parsed.findIndex(b=>b.start>=end)
    const pos=idx<0?documentText.length:(parsed[idx].markerStart??parsed[idx].start)
    const last=parsed.at(-1)
    const open=idx<0&&last?.type==='code'&&fencedCode(last.raw)
    const before=documentText.slice(0,pos)
    const close=open&&!open.closed?(before.endsWith('\n')?'':'\n')+open.marker:''
    const prefix=close+spacing(before+close,true)
    const suffix=idx<0?'':'\n\n'
    const original=before+prefix+suffix+documentText.slice(pos)
    caret.current=[0,0]
    edit({key:idx<0?'end':'g'+idx,original,start:pos+prefix.length,end:pos+prefix.length,
      insertAt:pos,initial:documentText,blank:true})
  }
  // Use the same provisional field as clicking a paragraph gap. Until the
  // reader actually types, its Markdown separators exist only in the editor.
  function exitBlock(block,direction){
    if(readOnly||input.current?.composing)return false
    // Reparse the latest text in continueBelow, which also places an upper
    // gap before any hidden table ID, never between that ID and its table.
    continueBelow(offset(direction<0?block.start:block.end))
    return true
  }
  // The page padding and side gutters extend beyond the regular writing
  // spaces. Only handle bare page surfaces, never a preview or a control.
  function pressBlank(e){
    if(readOnly||e.defaultPrevented||e.button!==0||e.ctrlKey||e.metaKey||e.altKey||e.shiftKey||
      !list.length||input.current?.composing)return
    const article=e.currentTarget.firstElementChild
    const section=e.target.parentElement===article&&e.target.matches('.moge-section')?e.target:null
    if(!section&&e.target!==e.currentTarget&&e.target!==article)return
    const index=section?Number(section.dataset.index):list.length-1
    const block=article.children[index]
    if(e.clientY<article.firstElementChild.getBoundingClientRect().top){
      e.preventDefault()
      if(editing?.key==='g0'&&input.current)input.current.focus()
      else exitBlock(list[0],-1)
      return
    }
    if(e.clientY<block.lastElementChild.getBoundingClientRect().bottom)return
    e.preventDefault()
    if(index<list.length-1)exitBlock(list[index],1)
    else if(editing?.key==='end'&&input.current)input.current.focus()
    else begin('end',source.length,source.length,'',0)
  }
  function openCode(left,raw,right){
    const next=codeInsertion(left,raw,right)
    if(!next)return false
    caret.current=null
    edit(next)
    onChange(next.original)
    return true
  }
  function codeBlock(){
    if(readOnly)return
    const active=root.current.querySelector('.fenced-editor .cm-content:focus')?.closest('.moge-section')
    const el=!active&&input.current
    const pos=active?offset(list[active.dataset.index].end):text.length
    let left=text.slice(0,pos),right=text.slice(pos),body=''
    if(el){
      const {from:a,to:b}=el.state.selection.main
      left=source.slice(0,editing.start)+prose.slice(0,a)
      right=prose.slice(b)+source.slice(editing.end)
      body=prose.slice(a,b)
    }
    const fence=fencedCode('```')
    return openCode(left,fence.encode(body),right)
  }
  function finish(){
    if(editing?.blank&&!current&&!pristine)onChange(editing.initial)
    edit(null)
  }
  function format(action){
    if(readOnly)return
    const inline=root.current.querySelector('.inline-cell-input:focus')
    if(inline){
      const edit=formatRange(inline.value,inline.selectionStart,inline.selectionEnd,action)
      if(!edit)return
      inline.setSelectionRange(edit.from,edit.to)
      document.execCommand('insertText',false,edit.insert)
      inline.setSelectionRange(edit.anchor,edit.head)
      return
    }
    if(root.current.querySelector('.fenced-editor :focus'))return
    const v=input.current
    if(v){
      const {from,to}=v.state.selection.main
      const change=formatRange(v.state.doc.toString(),from,to,action)
      if(change)applyEdit(v,change)
      return
    }
    const selection=getSelection()
    if(selection?.rangeCount&&!selection.isCollapsed){
      const range=selection.getRangeAt(0)
      const el=range.startContainer.parentElement?.closest('.edit-block')
      if(!el||!root.current.contains(el)||!el.contains(range.endContainer))return
      const i=el.parentElement.dataset.index,block=list[i]
      const a=offsetInBlock(el,range.startContainer,range.startOffset,block.raw)
      const b=offsetInBlock(el,range.endContainer,range.endOffset,block.raw)
      const change=formatRange(block.raw,a,b,action)
      if(!change)return
      const value=block.raw.slice(0,change.from)+change.insert+block.raw.slice(change.to)
      const start=offset(block.start),end=offset(block.end)
      edit({key:'b'+i,original:text,start,end,level:block.level})
      caret.current=[change.anchor,change.head].map(pos=>inputText(value.slice(0,pos)).length)
      onChange(text.slice(0,start)+value+text.slice(end))
      return
    }
    const change=formatRange('',0,0,action)
    if(!change)return
    begin('end',source.length,source.length,change.insert,change.anchor)
    caret.current=[change.anchor,change.head]
  }
  function fieldOffset(pos){
    const index=sourceOffset(current,pos)
    return editing.start+index+(editing.closing&&index>=editing.closingAt?editing.closing.length:0)
  }
  function insertionPoint(){
    return pristine?editing.insertAt:fieldOffset(input.current.state.selection.main.to)
  }
  function insert(body){
    const active=root.current.querySelector('.fenced-editor .cm-content:focus')?.closest('.moge-section')
    const pos=active?offset(list[active.dataset.index].end):input.current?insertionPoint():
      tableAt.current?.text===text?tableAt.current.pos:text.length
    tableAt.current=null
    const left=text.slice(0,pos)+fenceSuffix(text.slice(0,pos)),right=text.slice(pos)
    edit(null);onChange(left+gap(left,right,body)+right)
  }
  // Resolve the insertion site before a file picker or disk operation can
  // change focus. A live edit follows any text typed while the file is saved.
  function imageTarget(point){
    if(readOnly)return null
    const host=root.current
    const hit=point?document.elementFromPoint(point.x,point.y):document.activeElement
    if(point&&!host.contains(hit))return null
    if(host.contains(hit)&&hit.closest('.fenced-editor,.cell-preview,dialog'))return null
    const section=hit?.closest('.moge-section')
    const block=section&&list[Number(section.dataset.index)]
    const cell=hit?.closest('.moge-cell')
    if(cell&&host.contains(cell)&&block?.type==='table'){
      const r=cell.parentElement.rowIndex,c=cell.cellIndex
      const value=block.rows[r]?.[c]
      if(value==null||cell.querySelector('.cell-preview'))return null
      const field=cell.querySelector('.inline-cell-input')
      const pos=field?field.selectionEnd:point?atPoint(cell,point,value):value.length
      return items=>{
        if(!host.isConnected||latest.current!==text)return false
        const insert=markdownImages(items)
        if(field?.isConnected){
          field.focus({preventScroll:true})
          field.setSelectionRange(pos,pos)
          if(document.execCommand('insertText',false,insert))return true
        }
        const rows=block.rows.map(row=>row.slice())
        rows[r][c]=value.slice(0,pos)+insert+value.slice(pos)
        onChange(text.slice(0,offset(block.start))+serialize(rows,block.align)+text.slice(offset(block.end)))
        edit(null)
        return true
      }
    }
    const view=input.current
    const inProse=view&&(!point||view.dom.contains(hit)||hit?.closest('.block-input')?.contains(view.dom))
    let mark,at,between=false
    if(inProse){
      let pos=view.state.selection.main.to
      if(point){
        const img=hit.closest('.note-picture')
        const box=img?.getBoundingClientRect()
        pos=img?Number(point.x<box.left+box.width/2?img.dataset.imageStart:img.dataset.imageEnd)
          :view.posAtCoords(point,false)??pos
      }
      if(proseSpans(view.state.doc.toString()).some(s=>['inline','math'].includes(s.kind)&&pos>s.from&&pos<s.to))return null
      mark=imageBookmark.current={view,pos}
      at=pristine?editing.insertAt:fieldOffset(pos)
      between=pristine
    }else if(point&&block&&hit.closest('.edit-block')){
      const pos=atPoint(hit.closest('.edit-block'),point,block.raw)
      if(hit.closest('pre,code'))return null
      at=offset(block.start)+pos
    }else{
      const selection=getSelection()
      const range=!point&&selection?.rangeCount?selection.getRangeAt(0):null
      const el=range?.endContainer.parentElement?.closest('.edit-block')
      if(el&&host.contains(el)){
        const b=list[el.parentElement.dataset.index]
        at=offset(b.start)+offsetInBlock(el,range.endContainer,range.endOffset,b.raw)
      }else{
        if(point&&hit.closest('.table-block'))return null
        at=block?offset(block.markerStart??block.start):text.length
        between=true
      }
    }
    return items=>{
      if(!host.isConnected)return false
      const insert=markdownImages(items)
      if(mark&&input.current===view&&imageBookmark.current===mark){
        imageBookmark.current=null
        const pos=mark.pos
        const head=view.state.selection.main.head
        // If typing continued during the copy, keep the caret after that text.
        applyEdit(view,{from:pos,to:pos,insert,anchor:(mark.typed?Math.max(pos,head):pos)+insert.length})
        return true
      }
      if(latest.current!==text)return false
      const before=text.slice(0,at),after=text.slice(at)
      const left=between?before+fenceSuffix(before):before
      const prefix=between?spacing(left,true):''
      const next=left+prefix+insert+(between?spacing(after,false):'')+after
      const end=left.length+prefix.length+insert.length
      const parsed=blocks(next)
      const index=parsed.findIndex(b=>b.start<end&&end<=b.end)
      const b=parsed[index]
      if(!b||b.fence||b.type==='table')return false
      const cursor=inputText(next.slice(b.start,end)).length
      caret.current=[cursor,cursor]
      edit({key:'b'+index,original:next,start:b.start,end:b.end,level:b.level})
      onChange(next)
      return true
    }
  }
  useImperativeHandle(ref,()=>({
    format,codeBlock,imageTarget,
    contextAt(hit,point){
      const el=hit.closest('.edit-block')
      const section=hit.closest('.moge-section')
      const i=section?.dataset.index,b=section&&list[i]
      if(el&&b){
        const sel=getSelection()
        // Moving a rendered paragraph into CodeMirror must preserve both
        // endpoints of an existing range, including its Markdown delimiters.
        if(sel?.rangeCount&&!sel.isCollapsed&&el.contains(sel.focusNode)){
          const range=sel.getRangeAt(0)
          if(!el.contains(range.startContainer)||!el.contains(range.endContainer))return 'range'
          const ends=[range.startContainer,range.endContainer].map((node,n)=>
            offsetInBlock(el,node,n?range.endOffset:range.startOffset,b.raw))
          begin('b'+i,b.start,b.end,b.raw,ends[0],b.level)
          caret.current=ends.map(at=>inputText(b.raw.slice(0,at)).length)
          return 'selected'
        }
        begin('b'+i,b.start,b.end,b.raw,atPoint(el,point,b.raw),b.level)
      }else if(hit.closest('.writing-space')&&b){
        const at=b.markerStart??b.start
        begin('g'+i,at,at,'',0)
      }else if(!input.current||hit.closest('.writing-end')){
        begin('end',source.length,source.length,'',0)
      }else input.current.focus()
      return 'caret'
    },
    prepareTable(){
      const active=root.current.querySelector('.fenced-editor .cm-content:focus')?.closest('.moge-section')
      tableAt.current=active?{text,pos:offset(list[active.dataset.index].end)}:
        input.current?{text,pos:insertionPoint()}:null
    },
    insertTable(r,c){
      const row=Array(c).fill('')
      insert(serialize([row.map((_,i)=>loc('列 ','Column ')+(i+1)),...Array(r-1).fill(row)],row))
      return true
    },
    insertBlock(lang,body){insert('```'+lang+'\n'+body+'\n```');return true}
  }))
  useLayoutEffect(()=>trackSurface(root.current.closest('.markdown-workspace'),fileKey,'moge'),[fileKey])
  useLayoutEffect(()=>{
    const view=input.current
    if(!view||!caret.current)return
    const [anchor,head,x]=caret.current
    caret.current=null
    const clamp=n=>Math.max(0,Math.min(n,view.state.doc.length))
    let selection={anchor:clamp(anchor),head:clamp(head)}
    if(x!=null){
      const box=view.coordsAtPos(selection.head)
      const pos=box&&view.posAtCoords({x,y:(box.top+box.bottom)/2},false)
      if(pos!=null)selection={anchor:pos}
    }
    view.dispatch({selection,scrollIntoView:true})
    view.focus()
  })
  // Reparse only when crossing a block boundary; the stored list is intentionally
  // stable while typing. Never join across a table, code fence or hidden metadata.
  function navigate(direction,key,x){
    const parsed=blocks(text)
    const start=pristine?editing.insertAt:editing.start
    const end=pristine?editing.insertAt:offset(editing.end)
    const prev=direction<0
    const idx=prev?parsed.findLastIndex(b=>b.end<=start):parsed.findIndex(b=>b.start>=end)
    const block=parsed[idx]
    if(!block){
      // An isolated image, formula or divider can occupy the entire first
      // or last line. Keep ordinary paragraph navigation unchanged.
      if(pristine||!['ArrowUp','ArrowDown'].includes(key))return false
      const own=parsed[prev?0:parsed.length-1]
      if(!own||own.start!==start||own.end!==end)return false
      const image=own.type==='paragraph'&&proseSpans(own.raw).some(s=>
        s.kind==='image'&&!own.raw.slice(0,s.from).trim()&&!own.raw.slice(s.to).trim())
      if(!image&&!['math','thematicBreak','html','code'].includes(own.type))return false
      continueBelow(prev?start:end)
      return true
    }
    const deleting=key==='Backspace'||key==='Delete'
    if(deleting&&current){
      const gap=prev?text.slice(block.end,start):text.slice(end,block.start)
      if(block.type!=='paragraph'||gap.trim()||blocks(current)[0]?.type!=='paragraph')return false
      const a=prev?block.end:end,b=prev?start:block.start
      const next=text.slice(0,a)+text.slice(b)
      const after=blocks(next)
      const i=after.findIndex(n=>n.start<=a&&n.end>=a&&n.type==='paragraph')
      if(i<0)return false
      const joined=after[i]
      const pos=inputText(next.slice(joined.start,a)).length
      caret.current=[pos,pos]
      edit({key:'b'+i,original:next,start:joined.start,end:joined.end})
      onChange(next)
      return true
    }
    if(block.fence||block.type==='table'){
      edit(null)
      requestAnimationFrame(()=>{
        const el=root.current?.querySelector('[data-index="'+idx+'"]')
        if(block.fence){
          const folded=el?.querySelector('.fenced-editor[data-folded=true] .code-disclosure')
          if(folded){folded.focus();return}
          const host=el?.querySelector('.cm-content')
          const view=host&&EditorView.findFromDOM(host)
          if(view){
            view.dispatch({selection:{anchor:prev?view.state.doc.length:0},scrollIntoView:true})
            view.focus()
          }
        }else{
          const cells=el?.querySelectorAll('.moge-cell')
          cells?.[prev?cells.length-1:0]?.focus()
        }
      })
      return true
    }
    const pos=prev?inputText(block.raw).length:0
    caret.current=[pos,pos,x]
    edit({key:'b'+idx,original:text,start:block.start,end:block.end,level:block.level})
    return true
  }
  function keyDown(e,v){
    if(e.key==='Escape'||(e.key==='Enter'&&(e.metaKey||e.ctrlKey))){
      finish()
      return true
    }
    const {from,to}=v.state.selection.main
    const value=v.state.doc.toString()
    if((e.ctrlKey||e.metaKey)&&e.altKey&&/^Digit[0-6]$/.test(e.code)){
      format('h'+e.code.slice(-1))
      return true
    }
    if((e.ctrlKey||e.metaKey)&&!e.altKey){
      const key=e.key.toLowerCase()
      const action=(e.shiftKey?{x:'strike',h:'highlight'}:{b:'bold',i:'italic',e:'code',k:'link'})[key]
      if(action){format(action);return true}
    }
    if(!e.shiftKey&&!e.altKey&&!e.metaKey&&!e.ctrlKey&&e.key==='ArrowRight'){
      const span=proseSpans(value).find(s=>s.b===to&&s.a<=from&&s.to>to)
      if(span){
        v.dispatch({selection:{anchor:span.to},scrollIntoView:true})
        return true
      }
    }
    if(!e.shiftKey&&!e.altKey&&!e.metaKey&&!e.ctrlKey&&from===to){
      if(from===0&&['ArrowLeft','Backspace'].includes(e.key))return navigate(-1,e.key)
      if(to===value.length&&['ArrowRight','Delete'].includes(e.key))return navigate(1,e.key)
      if(e.key==='ArrowUp'||e.key==='ArrowDown'){
        const up=e.key==='ArrowUp'
        const here=v.coordsAtPos(from),edge=v.coordsAtPos(up?0:value.length)
        if(here&&edge&&Math.abs(here.top-edge.top)<3)return navigate(up?-1:1,e.key,here.left)
      }
    }
    if(e.key!=='Enter')return false
    const formula=from===to&&!e.shiftKey&&classicMathBreak(value,from)
    if(formula){applyEdit(v,formula);return true}
    const atEnd=from===value.length||(from===to&&proseSpans(value).some(s=>s.to===value.length&&s.b<=from))
    const before=value.slice(0,from),lineStart=before.lastIndexOf('\n')+1
    const fence=from===to&&!e.shiftKey&&classicOpener(value,from)
    if(fence&&openCode(source.slice(0,editing.start)+fence.left,
      fence.raw,fence.right+source.slice(editing.end)))return true
    const {insert,remove=0}=lineBreak(before,e.shiftKey)
    if(remove&&atEnd&&lineStart>0){
      const left=source.slice(0,editing.start)+before.slice(0,lineStart-1)
      const next=left+source.slice(editing.end)
      onChange(next)
      continueBelow(left.length,next)
      return true
    }
    if(insert==='\n\n'&&atEnd&&value.trim()){
      continueBelow()
      return true
    }
    if(insert==='\n\n'&&from>0&&value.slice(to).trim()&&!editing.closing){
      const left=source.slice(0,editing.start)+before+insert
      const next=left+value.slice(to)+source.slice(editing.end)
      const parsed=blocks(next)
      const idx=parsed.findIndex(b=>b.start===left.length)
      const b=parsed[idx]
      if(b&&!b.fence&&b.type!=='table'){
        edit({key:'b'+idx,original:next,start:b.start,end:b.end,level:b.level})
        caret.current=[0,0]
        onChange(next)
        return true
      }
    }
    applyEdit(v,{from:from-remove,to,insert,anchor:from-remove+insert.length})
    return true
  }
  function paste(e,v){
    const value=e.clipboardData?.getData('text/plain')
    if(!value||!/(^ {0,3}(?:`{3,}|~{3,})|^#{1,6} |^\s*[-*+] |^> |\|\s*:?-{2,})/m.test(value))return false
    // A negative term or a matrix row can resemble a Markdown list.
    // Let CodeMirror paste a single complete formula at the actual caret.
    const trimmed=value.trim()
    const [single]=mathSpans(trimmed)
    if(single?.from===0&&single.to===trimmed.length)return false
    const {from:a,to:b}=v.state.selection.main
    const left=prose.slice(0,a),right=prose.slice(b)
    const complete=value+fenceSuffix(value)
    if(/^ {0,3}(?:`{3,}|~{3,})/.test(complete)&&blocks(complete).length===1&&
      openCode(source.slice(0,editing.start)+left,complete,right+source.slice(editing.end)))return true
    if(!complete.includes('\n'))return false
    update(left+gap(left,right,complete)+right)
    edit(null)
    return true
  }
  const level=current.match(/^ {0,3}(#{1,6})[ \t]/)?.[1].length||(/\n(?:=+|-+)\s*$/.test(current)?editing?.level:0)
  const field=editing&&!editing.code&&<ProseInput key={editing.key+':'+editing.start} ref={input} value={prose} empty={!text&&!current}
    readOnly={readOnly} images={images} imageBookmark={imageBookmark} level={level||0} typewriter={typewriter} onKey={keyDown} onChange={update} onBlur={blurField} onPaste={paste}/>
  // Keep the outline mounted without rebuilding the title tree for each prose edit.
  const activeHeading=level?prose:''
  const liveKey=level?editing?.key:null
  const untitled=loc('未命名标题','Untitled heading')
  const headingIndex=useMemo(()=>{
    if(!outline)return null
    const entries=[]
    function append(key,index,block){
      const active=liveKey===key
      const depth=active?level:block?.level
      if(!depth)return
      const label=active?blocks(activeHeading)[0]?.title:block.title
      entries.push({key:'h'+entries.length,index,active,level:depth,label:label||untitled})
    }
    list.forEach((b,i)=>{
      if(liveKey==='g'+i)append(liveKey,i)
      append('b'+i,i,b)
    })
    if(liveKey==='end')append('end')
    function targets(){
      const sections=root.current.querySelectorAll('.moge-section')
      return entries.map(h=>h.active?root.current.querySelector('.block-input'):sections[h.index]?.querySelector('.edit-block'))
    }
    return <HeadingIndex host={outline} fileKey={fileKey} entries={entries} root={root}
      activeKey={entries.find(h=>h.active)?.key} getTargets={targets}/>
  },[outline,list,fileKey,liveKey,activeHeading,level,untitled])
  function render(raw,tasks=false){if(!raw)return null;if(/^[\p{L}\p{N} ，。！？、]+$/u.test(raw))return <p>{raw}</p>;return <Render raw={raw} images={images} tasks={tasks} openLink={openLink}/>}
  function activate(e,b,i){
    if(e.target.matches('input[type=checkbox]')&&b.tasks?.length&&!readOnly){
      const index=[...e.currentTarget.querySelectorAll('input[type=checkbox]')].indexOf(e.target)
      if(b.tasks[index]!=null){
        const pos=offset(b.tasks[index])
        if(/[xX ]/.test(text[pos])){
          edit(null)
          onChange(text.slice(0,pos)+(text[pos]===' '?'x':' ')+text.slice(pos+1))
        }
      }
      return
    }
    const selection=getSelection()
    if(readOnly||e.target.closest('a,button,textarea,input')||
      (!selection?.isCollapsed&&e.currentTarget.contains(selection?.focusNode)))return
    // Rendered fractions and matrices contain extra accessibility text.
    // Use the original source range instead of counting glyphs in KaTeX.
    const formula=e.target.closest('.frock-math[data-math-start]')
    const span=formula&&mathSpans(b.raw).find(s=>s.from===Number(formula.dataset.mathStart))
    const pos=span?b.raw.slice(0,span.to-span.close.length).trimEnd().length:
      atPoint(e.currentTarget,{x:e.clientX,y:e.clientY},b.raw)
    begin('b'+i,b.start,b.end,b.raw,pos,b.level)
  }
  let diagramIndex=0
  const seen=new Map()
  const codeBlocks=list.map((block,i)=>{
    const fence=editing?.key==='code'+i?activeFence:block.fence
    if(!fence)return null
    const foldKey=fence.closed?codeFoldKey(fence.info,fence.body,seen):null
    const index=fence.closed&&isMermaid(fence.info)?diagramIndex++:null
    return {fence,foldKey,diagram:index==null?null:
      <MermaidDiagram key={index} fileKey={fileKey} index={index} source={fence.body}/>}
  })
  return <div ref={root} tabIndex={-1} data-child={owner.includes('.cells/table-')} className="markdown-editor-layout moge-layout"
    onMouseDown={pressBlank}>
    <article className={'moge markdown'+(focusMode?' focused':'')+(typewriter?' typewriter':'')}
      onKeyDown={e=>{
        if(!e.nativeEvent.isComposing&&(e.metaKey||e.ctrlKey)&&e.altKey&&e.code==='KeyC'&&!e.target.closest('table,dialog')){
          e.preventDefault()
          if(!e.repeat)codeBlock()
        }
      }} onMouseDown={e=>{
      if(e.target===e.currentTarget&&editing?.key==='end'&&input.current){
        e.preventDefault()
        input.current.focus()
      }
      if(input.current&&e.target.closest('.writing-space,.edit-block')&&!e.target.matches('input'))e.preventDefault()
    }}>
      {list.map((b,i)=><div className="moge-section" key={i} data-index={i}>
        {editing?.key==='g'+i?field:<div className="writing-space" onClick={()=>begin('g'+i,b.markerStart??b.start,b.markerStart??b.start,'',0)}/>}
        {b.fence?<FencedEditor key={'code-'+i} readOnly={readOnly} fileKey={fileKey} foldKey={codeBlocks[i].foldKey}
          editing={editing?.key==='code'+i} info={codeBlocks[i].fence.info} body={codeBlocks[i].fence.body}
          autoFocus={editing?.key==='code'+i&&editing.autoFocus}
          onExit={direction=>exitBlock(b,direction)}
          onChange={(value,info)=>{
            const a=offset(b.start),z=offset(b.end)
            const {fence}=codeBlocks[i]
            const next=text.slice(0,a)+fence.encode(value,info)+text.slice(z)
            if(editing?.key!=='code'+i){
              const index=editing&&!editing.code?blocks(text).findIndex(item=>item.start===a):i
              edit({key:'code'+index,original:text,start:a,end:z,code:fence})
            }
            onChange(next)
          }}/>:(editing?.key==='b'+i?field:b.type==='table'?
          <MogeTable remove={()=>removeTable(b)} images={images} block={b} owner={owner} desktop={desktop} readOnly={readOnly} openChild={openChild} render={render}
            onExit={direction=>exitBlock(b,direction)}
            replace={(value,path)=>{onChange(text.slice(0,offset(b.start))+value+text.slice(offset(b.end)));edit(null);if(path)openChild(path,true)}}/>:
          <div className="edit-block" onClick={e=>activate(e,b,i)}>{b.type==='html'?<pre>{b.raw}</pre>:render(b.raw,!!b.tasks?.length&&!readOnly)}</div>)}
        {codeBlocks[i]?.diagram}
      </div>)}
      {editing?.key==='end'?field:<div className="writing-space writing-end" onClick={()=>begin('end',source.length,source.length,'',0)}>{!text&&loc('点击此处开始写作…','Click to start writing…')}</div>}
    </article>
    {headingIndex}
  </div>
}
