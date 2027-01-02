import {EditorState,StateEffect,StateField,Transaction} from '@codemirror/state'
import {syntaxTree,ensureSyntaxTree} from '@codemirror/language'
import {isolateHistory,insertNewlineAndIndent,indentMore,indentLess,selectAll} from '@codemirror/commands'
import {deleteMarkupBackward,insertNewlineContinueMarkup} from '@codemirror/lang-markdown'
import {tableMarkerId,tableRemovalRange} from './tableRemoval.js'
import {formatRange} from './writing.js'
import {fenceShortcut,fencedCode,fenceSuffix} from './mogeText.js'

export function replace(view,from,to,insert,anchor=from+insert.length,head=anchor,focus=true){
  if(view.state.readOnly)return false
  view.dispatch({changes:{from,to,insert},selection:{anchor,head},annotations:isolateHistory.of('full'),
    userEvent:'input',scrollIntoView:focus})
  if(focus)view.focus()
  return true
}

export function canvasReference(raw){
  return /^```canvas[ \t]*\n([^\n]+)\n```[ \t]*$/.exec(raw)?.[1].trim()
}

// Several places in one note can reference the same file. Revalidate this
// particular fence after any pending board edits have finished saving.
export function removeCanvasEmbed(view,from,to,path){
  const {state}=view,{doc}=state
  if(state.readOnly||view.composing||!path||from<0||to>doc.length||to<=from)return false
  const block=fenceAt(state,from)
  if(block?.name!=='FencedCode'||block.parent?.name!=='Document'||block.from!==from||block.to!==to||
    canvasReference(state.sliceDoc(from,to))!==path)return false
  const start=doc.lineAt(from).from
  if(state.sliceDoc(start,from).trim())return false
  // Remove the separator introduced by insertion, keeping adjacent prose
  // in distinct paragraphs even if there were no blank lines originally.
  const before=state.sliceDoc(Math.max(0,start-2),start).match(/\n*$/)[0].length
  const after=state.sliceDoc(to,to+2).match(/^\n*/)[0].length
  if(to===doc.length)return replace(view,start-before,to,'')
  const trim=start===0?after:Math.max(0,before+after-2)
  return replace(view,start,to+trim,'')
}

export function tableMarker(state,node){
  const prev=node.prevSibling
  if(prev?.name!=='CommentBlock'||state.sliceDoc(prev.to,node.from).trim())return
  const id=tableMarkerId(state.sliceDoc(prev.from,prev.to))
  if(id)return {id,start:prev.from}
}

export function removeLiveTable(view,from,to,raw,id){
  const {state}=view
  if(state.readOnly||view.composing||from<0||to>state.doc.length||to<=from||state.sliceDoc(from,to)!==raw)return false
  const tree=ensureSyntaxTree(state,to,30)||syntaxTree(state)
  let node=tree.resolve(from,1)
  while(node&&node.name!=='Table')node=node.parent
  if(node?.parent?.name!=='Document'||node.from!==from||node.to!==to)return false
  const marker=tableMarker(state,node)
  if(marker?.id!==id)return false
  const range=tableRemovalRange(state.doc.toString(),marker?.start??from,to)
  return !!range&&replace(view,range.from,range.to,'')
}

export function format(view,action){
  const {from,to}=view.state.selection.main
  const change=formatRange(view.state.doc.toString(),from,to,action)
  return !!change&&replace(view,change.from,change.to,change.insert,change.anchor,change.head)
}

function boundary(doc,from,to,body,at){
  const before=doc.sliceString(Math.max(0,from-2),from)
  const after=doc.sliceString(to,to+2)
  const prefix=!before||before.endsWith('\n\n')?'':before.endsWith('\n')?'\n':'\n\n'
  const suffix=!after?'\n\n':after.startsWith('\n\n')?'':after.startsWith('\n')?'\n':'\n\n'
  return {from,to,insert:prefix+body+suffix,at:from+prefix.length+at}
}
export function insertBlock(view,body,at=body.length){
  const {from,to}=view.state.selection.main
  const change=boundary(view.state.doc,from,to,body,at)
  return replace(view,from,to,change.insert,change.at+(at===body.length?2:0))
}
// Insert a diagram beside the current code panel, never as a nested fence
// that could end the original block and turn later prose into code.
export function insertDiagram(view,body){
  const {state}=view
  const {to}=state.selection.main
  const block=fenceAt(state,to)
  const unclosed=block?.name==='FencedCode'&&block.getChildren('CodeMark').length<2
  const pos=unclosed?state.doc.lineAt(block.from).from:block?.to??to
  const change=boundary(state.doc,pos,pos,body,body.indexOf('\n')+1)
  return replace(view,pos,pos,change.insert,change.at)
}
export function codeBlock(view){
  const {from,to}=view.state.selection.main
  const selected=view.state.sliceDoc(from,to)
  const body=fencedCode('```').encode(selected)
  return insertBlock(view,body,body.indexOf('\n')+1)
}
export function fenceAt(state,pos){
  const tree=ensureSyntaxTree(state,pos+1,15)||syntaxTree(state)
  for(let n=tree.resolve(pos,-1);n;n=n.parent)if(n.name==='FencedCode'||n.name==='CodeBlock')return n
  const next=tree.resolve(pos,1)
  for(let n=next;n;n=n.parent)if(n.name==='FencedCode'||n.name==='CodeBlock')return n
  return null
}

// Pair at the moment the opener is entered. Waiting for Return allows the
// Markdown parser to consume later notes, including a different block's end.
// Keep the cursor after the opening marker so a language can still be typed.
const pairing=StateEffect.define()
const pendingFence=StateField.define({
  create:()=>null,
  update(pending,tr){
    for(const e of tr.effects)if(e.is(pairing))return e.value
    if(!pending||tr.newSelection.ranges.length!==1)return null
    const line=tr.newDoc.lineAt(tr.newSelection.main.head)
    return line.from===pending.from&&(!tr.docChanged||tr.isUserEvent('input.type')||tr.isUserEvent('delete'))?pending:null
  }
})

// Lists and block quotes require the closing marker to have the same
// container prefix, with list markers replaced by continuation indentation.
function openingLine(text){
  const prefix=/^[ \t>]*(?:(?:[-+*]|\d{1,9}[.)])[ \t]+[ \t>]*)?(?=`{3,}|~{3,})/.exec(text)?.[0]
  if(prefix==null)return
  const fence=fencedCode(text.slice(prefix.length))
  if(fence)return {prefix,pad:prefix.replace(/[^>\t ]/g,' '),marker:fence.marker}
}

// A Markdown closing fence must be alone on its line. In Live editing,
// protect its boundary from normal typing or a single Delete/Backspace.
// Explicit range edits, raw source changes and imported files remain literal.
export const liveFenceBoundary=EditorState.transactionFilter.of(tr=>{
  const state=tr.startState
  if(!tr.docChanged||state.readOnly||state.selection.ranges.length!==1||!state.selection.main.empty||
     tr.annotation(Transaction.remote)||!(tr.isUserEvent('input.type')||tr.isUserEvent('input.paste')||tr.isUserEvent('delete')))return tr
  const at=state.selection.main.head
  let edit,count=0
  tr.changes.iterChanges((from,to,start,end,insert)=>{count++;edit={from,to,start,end,insert}})
  if(count!==1)return tr
  const {from,to,start,end,insert}=edit
  const before=state.doc.lineAt(from)
  const marker=/(?:`{3,}|~{3,})[ \t]*$/
  const deleting=tr.isUserEvent('delete')
  if(deleting&&(to!==from+1||insert.length))return tr
  const step={selection:{anchor:at===from?to:from}}
  if(deleting&&from===before.to&&before.text.trim()){
    const next=state.doc.lineAt(to)
    if(marker.test(next.text)){
      const closing=fenceAt(state,next.to)?.getChildren('CodeMark')[1]
      if(closing&&closing.from>=next.from&&closing.to<=next.to)return step
    }
  }
  if(!marker.test(before.text))return tr
  const block=fenceAt(state,before.to)
  const close=block?.getChildren('CodeMark')[1]
  if(!close||close.from<before.from||close.to>before.to)return tr
  if(deleting){
    if(from===before.to&&state.doc.lineAt(to).text.trim())return step
    if(from>=close.from&&to<=close.to&&close.to-close.from<=block.firstChild.to-block.firstChild.from)
      return {selection:{anchor:at===from?close.to:close.from}}
    return tr
  }
  if(to>before.to||!insert.length)return tr
  if(from>=close.from&&from<close.to&&from===to){
    if(insert.length<=close.to-from&&insert.toString()===state.sliceDoc(from,from+insert.length))
      return {selection:{anchor:from+insert.length}}
    // Writing at the start of the closer adds code on its own line.
    if(from===close.from){
      if(!insert.line(insert.lines).text.trim())return tr
      return [tr,{sequential:true,changes:{from:end,insert:'\n'+before.text.slice(0,from-before.from)},selection:{anchor:end}}]
    }
    return {changes:{from:before.to,insert:'\n'+insert.toString()},selection:{anchor:before.to+1+insert.length},userEvent:tr.annotation(Transaction.userEvent)}
  }
  if(from<close.to||!insert.line(1).text.trim())return tr
  const tail=insert.toString()
  if(/^(?:`+|~+)[ \t]*$/.test(tail)&&tail[0]===state.sliceDoc(close.from,close.from+1))return tr
  const suffix=fenceSuffix(tail)
  const changes=[{from:start,insert:'\n'}]
  if(suffix)changes.push({from:end,insert:suffix})
  return [tr,{sequential:true,changes,selection:{anchor:end+1}}]
})

function completeFence(tr){
  const state=tr.startState
  const paste=tr.isUserEvent('input.paste')
  const pending=state.field(pendingFence)
  if(!tr.docChanged||state.readOnly||tr.annotation(Transaction.remote)||state.selection.ranges.length!==1||
     !(paste||tr.isUserEvent('input.type')||pending&&tr.isUserEvent('delete')))return tr
  let edit,count=0
  tr.changes.iterChanges((from,to,_start,end,insert)=>{count++;edit={from,to,end,insert}})
  if(count!==1)return tr
  const {from,to,end,insert}=edit
  const old=state.doc.lineAt(from),next=tr.newDoc.lineAt(end)
  const patch=(changes,effects)=>[tr,{changes,effects,sequential:true,selection:tr.newSelection}]
  // Only adjust an untouched, auto-created closing line. Existing file
  // delimiters and code bodies are never removed on a Backspace.
  if(pending&&old.from===pending.from&&to<=old.to&&next.from===old.from){
    const opening=openingLine(old.text)
    const closer=opening&&opening.pad+opening.marker
    if(opening&&old.number<state.doc.lines&&state.doc.line(old.number+1).text===closer){
      const updated=openingLine(next.text)
      if(!updated)return patch({from:next.to,to:next.to+1+closer.length+pending.extra},pairing.of(null))
      const value=updated.pad+updated.marker
      if(value!==closer)return patch({from:next.to+1,to:next.to+1+closer.length,insert:value})
    }
    return tr
  }
  if(!insert.length)return tr
  const prefix=old.text.slice(0,from-old.from)
  if(!paste&&!/[`~]/.test(insert.line(1).text)&&!/[`~]{2,}$/.test(prefix))return tr
  const raw=prefix+insert.toString()
  if(!/(?:`{3,}|~{3,})/.test(raw))return tr
  const inside=fenceAt(state,from)
  if(inside){
    // Typing the end marker by hand just before the matching closing line
    // should step over it. A second closer would start another open block.
    const close=inside.getChildren('CodeMark')[1]
    if(close&&inside.from<old.from&&to<state.doc.lineAt(close.from).from){
      // The user may paste a closer with a trailing newline, or type it
      // above blank lines. Keep their newlines and remove only the duplicate.
      const original=tr.newDoc.lineAt(tr.changes.mapPos(close.from,1))
      const typed=tr.newDoc.sliceString(old.from,end).trimEnd()
      const last=typed.slice(typed.lastIndexOf('\n')+1)
      if(last.trim()===original.text.trim()&&!tr.newDoc.sliceString(end,original.from).trim()){
        return [tr,{sequential:true,changes:{from:original.from-1,to:original.to},
          selection:{anchor:Math.min(end,original.from-1)}}]
      }
    }
    return tr
  }
  const extra=Number(end<next.to)
  const tail=extra?'\n':''
  if(insert.lines===1){
    const opener=openingLine(raw)
    if(!opener||openingLine(prefix))return tr
    if(!/^ {0,3}$/.test(opener.prefix)){
      const pos=old.from+opener.prefix.length
      const parsed=fenceAt(tr.state,pos+1)
      if(parsed?.name!=='FencedCode'||parsed.from!==pos)return tr
    }
    const closer=opener.pad+opener.marker
    return patch({from:end,insert:'\n'+closer+tail},pairing.of({from:old.from,extra}))
  }
  // Parse only the pasted fragment. A later fence in the note must never
  // be borrowed to close an incomplete snippet from the clipboard.
  const split=!/^ {0,3}$/.test(prefix)&&!!fencedCode(insert.line(1).text)
  const suffix=fenceSuffix(split?insert.toString():raw)
  const closed=/^ {0,3}(?:`{3,}|~{3,})[ \t]*$/.test(insert.line(insert.lines).text)
  const finish=suffix?(raw.endsWith('\n')?'\n':'')+suffix+tail:closed?tail:''
  if(split)return [tr,{sequential:true,changes:[{from,insert:'\n'},{from:end,insert:finish}],selection:{anchor:end+1}}]
  if(finish)return patch({from:end,insert:finish})
  return tr
}
export const fenceCompletion=[pendingFence,EditorState.transactionFilter.of(completeFence)]

export function enter(view,prefs,soft=false){
  const {state}=view,{doc}=state
  const {from,to,empty}=state.selection.main
  const line=doc.lineAt(from),prefix=line.text.slice(0,from-line.from)
  const fence=fenceAt(state,from)
  if(fence?.name==='FencedCode'&&empty&&prefs.autoFence&&from<line.to){
    const close=fence.getChildren('CodeMark')[1]
    if(close&&from>close.from&&from<close.to)return replace(view,line.to,line.to,'\n')
  }
  const opener=prefs.autoFence&&empty&&!soft&&from===line.to&&fenceShortcut(prefix)
  if(opener&&(!fence||fence.from===line.from+prefix.search(/\S/))){
    const complete=fence&&fencedCode(state.sliceDoc(fence.from,fence.to))?.closed
    if(!complete){
      const marker=prefix.match(/^ */)[0]
      const text=marker+opener.marker+opener.info
      return replace(view,line.from,from,text+'\n\n'+marker+opener.marker,line.from+text.length+1)
    }
  }
  if(fence?.name==='FencedCode'&&empty&&!soft&&prefs.autoFence&&from===line.to){
    const row=doc.lineAt(fence.from)
    const opening=openingLine(row.text)
    const close=fence.getChildren('CodeMark')[1]
    if(opening?.pad&&(!close||line.number<doc.lineAt(close.from).number)){
      const insert='\n'+opening.pad
      return replace(view,from,to,insert+(!close&&line.number===row.number?insert+opening.marker:''))
    }
  }
  if(fence||!empty||state.selection.ranges.length>1)return insertNewlineAndIndent(view)
  if(!soft&&!prefs.autoList)return insertNewlineAndIndent(view)
  if(soft)return replace(view,from,to,'  \n')
  if(line.to===to&&/^\s*(?:(?:>\s*)+|(?:[-*+]|\d+[.)])\s+)$/.test(prefix)){
    return replace(view,line.from,to,'')
  }
  const task=/^(\s*(?:>\s*)*)([-+*]|\d+[.)])\s+\[[ xX]\]\s+(.*)$/.exec(prefix)
  if(task){
    if(!task[3].trim()&&line.to===to)return replace(view,line.from,to,task[1])
    return replace(view,from,to,'\n'+task[1]+task[2].replace(/^\d+/,n=>String(+n+1))+' [ ] ')
  }
  return insertNewlineContinueMarkup(view)||insertNewlineAndIndent(view)
}

function codeBody(state,block){
  if(!block)return null
  const [opening,closing]=block.getChildren('CodeMark')
  if(!opening)return {from:block.from,to:block.to}
  const first=state.doc.lineAt(opening.from)
  let from=Math.min(block.to,first.to+1)
  const to=closing?Math.max(from,state.doc.lineAt(closing.from).from-1):block.to
  // Preserve a quote or list's first continuation prefix on replacement.
  if(block.parent?.name!=='Document'){
    const pad=openingLine(first.text)?.pad
    if(pad&&from+pad.length<=to&&state.sliceDoc(from,from+pad.length)===pad)from+=pad.length
  }
  return {from,to}
}
export function codeRange(state,pos){
  return codeBody(state,fenceAt(state,pos))
}

// Live editing shares one CodeMirror document. A code panel is a selection
// boundary only when the current selection is entirely within that panel.
export function selectLiveRegion(view,sourceMode){
  const {state}=view
  const block=!sourceMode&&fenceAt(state,state.selection.main.head)
  if(!block||state.selection.ranges.some(r=>r.from<block.from||r.to>block.to))return selectAll(view)
  const {from,to}=codeBody(state,block)
  view.dispatch({selection:{anchor:from,head:to},userEvent:'select'})
  return true
}
// Existing incomplete Markdown is never changed merely by opening it.
// Repair only the still-unclosed fence attached to this particular button.
export function closeOpenFence(view,from,at,leave=false){
  const {state}=view
  if(state.readOnly||view.composing||from<0||at<from||at>state.doc.length)return false
  const block=fenceAt(state,from+1)
  if(block?.name!=='FencedCode'||block.from!==from||block.to<at||block.getChildren('CodeMark').length!==1)return false
  const first=state.doc.lineAt(from),row=state.doc.lineAt(at)
  const opener=openingLine(first.text)
  if(!opener||row.to!==at)return false
  const gap=first.number===row.number?'\n'+opener.pad:''
  const close=gap+'\n'+opener.pad+opener.marker
  return leave?replace(view,at,at,close+'\n'):replace(view,at,at,close,at+gap.length)
}
export function afterFence(view,at=view.state.selection.main.head){
  const {state}=view
  if(state.readOnly||view.composing)return false
  const fence=fenceAt(state,at)
  if(!fence)return false
  const end=fence.to
  const [first,last]=fence.getChildren('CodeMark')
  if(first&&!last)return closeOpenFence(view,fence.from,state.doc.lineAt(state.selection.main.head).to,true)
  // Reuse an existing blank row, never the start of the next paragraph.
  const row=state.doc.lineAt(end)
  if(row.number<state.doc.lines&&!state.doc.line(row.number+1).length){
    const second=row.number+2
    const anchor=second<=state.doc.lines&&!state.doc.line(second).length?end+2:end+1
    view.dispatch({selection:{anchor},scrollIntoView:true})
    view.focus()
    return true
  }
  return replace(view,end,end,row.number<state.doc.lines?'\n':'\n\n')
}
export function backspace(view){
  const {state}=view
  const {from,empty}=state.selection.main
  if(!empty||state.selection.ranges.length>1||fenceAt(state,from))return false
  const line=state.doc.lineAt(from)
  if(from===line.to&&/^\s*(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s*)?$/.test(line.text))
    return replace(view,line.from,line.to,'')
  return deleteMarkupBackward(view)
}
export function tab(view,reverse=false){
  const {from,to}=view.state.selection.main
  if(reverse)return indentLess(view)
  const line=view.state.doc.lineAt(from)
  if(to>from||view.state.selection.ranges.length>1||/^\s*(?:[-+*]|\d+[.)]|>)\s+/.test(line.text)&&!fenceAt(view.state,from))return indentMore(view)
  return replace(view,from,to,' '.repeat(view.state.tabSize-(from-line.from)%view.state.tabSize))
}
export function toggleTask(view,pos=view.state.selection.main.head){
  const line=view.state.doc.lineAt(pos)
  if(fenceAt(view.state,pos))return false
  const match=/^(\s*(?:>\s*)*(?:[-*+]|\d+[.)])\s+\[)([xX ])\]/.exec(line.text)
  if(!match)return false
  const from=line.from+match[1].length
  return replace(view,from,from+1,match[2]===' '?'x':' ',pos)
}

export function unwrapPaste(text){
  const raw=text.replace(/\r\n?/g,'\n')
  const m=/^(`{3,}|~{3,})(?:md|markdown)[ \t]*\n([\s\S]*?)\n\1[ \t]*\n?$/i.exec(raw)
  if(!m||m[2].split('\n').some(line=>line.trim()===m[1]))return text
  return m[2]
}
