import {EditorState,StateEffect,StateField,Transaction,MapMode} from '@codemirror/state'
import {ensureSyntaxTree,syntaxTree} from '@codemirror/language'
import {invertedEffects,isolateHistory,redoDepth} from '@codemirror/commands'
import {codeRange,fenceAt,tableMarker} from './liveCommands.js'
import {mathSpans} from './mathSyntax.js'

// A real caret line works with the IME, paste and selection. Until it is used,
// omit just the new line breaks from the file, including at the start of a note.
function mapGap(gap,changes){
  if(!gap||gap.to>changes.length)return null
  const from=changes.mapPos(gap.from,1,MapMode.TrackAfter)
  const to=changes.mapPos(gap.to,-1,MapMode.TrackBefore)
  const anchor=changes.mapPos(gap.anchor,1)
  if(from==null||to==null||to-from!==gap.to-gap.from||anchor!==changes.mapPos(gap.anchor,-1))return null
  return {from,to,anchor}
}
const setEmptyLine=StateEffect.define({map:mapGap})
const emptyLine=StateField.define({
  create:()=>null,
  update(active,tr){
    const effect=tr.effects.findLast(e=>e.is(setEmptyLine))
    if(effect){
      const gap=effect.value
      return gap&&gap.to<=tr.newDoc.length&&/^\n{1,3}$/.test(tr.newDoc.sliceString(gap.from,gap.to))?gap:null
    }
    if(!active||!tr.docChanged)return active
    return tr.annotation(Transaction.remote)?null:mapGap(active,tr.changes)
  }
})

export const codeExitState=[emptyLine,invertedEffects.of(tr=>{
  if(!tr.docChanged)return []
  const before=tr.startState.field(emptyLine)
  return !!before!==!!tr.state.field(emptyLine)?[setEmptyLine.of(before)]:[]
})]

export function pendingLine(state){
  return state.field(emptyLine,false)
}

export function noteBody(state){
  const gap=pendingLine(state)
  return gap?state.sliceDoc(0,gap.from)+state.sliceDoc(gap.to):state.doc.toString()
}

const temporary=[Transaction.addToHistory.of(false),Transaction.remote.of(true),isolateHistory.of('full')]
export function clearEmptyLine(view){
  const {state}=view,gap=pendingLine(state)
  // Redo may still target the provisional line following an undo.
  if(!gap||redoDepth(state))return
  view.dispatch({changes:{from:gap.from,to:gap.to},annotations:temporary})
}

function move(view,anchor,at,count=0){
  const action={selection:{anchor},scrollIntoView:true}
  if(count){
    const old=pendingLine(view.state)
    const changes=[{from:at,insert:'\n'.repeat(count)}]
    if(old){
      changes.push({from:old.from,to:old.to})
      if(old.to<=at){at-=old.to-old.from;anchor-=old.to-old.from}
    }
    view.dispatch({...action,changes,selection:{anchor},effects:setEmptyLine.of({from:at,to:at+count,anchor}),annotations:temporary})
  }else view.dispatch(action)
  view.focus()
  return true
}

function tableAt(state,pos){
  const tree=ensureSyntaxTree(state,pos,20)||syntaxTree(state)
  const node=tree.topNode.childBefore(pos)
  return node?.name==='Table'&&node.to===pos?node:null
}

// In GFM even ordinary text on the very next line is another table row.
// The first line after the table must stay empty. Never consume a following
// paragraph to make room, even when the next block is another table.
function below(view,end,lines=1){
  const {doc}=view.state
  let available=0
  while(available<lines&&end+available<doc.length&&doc.sliceString(end+available,end+available+1)==='\n')available++
  const at=end+available
  const trailing=at<doc.length&&doc.sliceString(at,at+1)!=='\n'
  return move(view,end+lines,at,lines-available+(trailing?lines:0))
}

function above(view,start){
  const {state}=view,{doc}=state
  const line=doc.lineAt(start)
  if(line.number===1)return move(view,0,0,2)
  const gap=pendingLine(state)
  if(gap?.to===line.from&&gap.anchor===gap.from)return move(view,gap.anchor)
  const prev=doc.line(line.number-1)
  if(tableAt(state,prev.to))return below(view,prev.to,2)
  if(!prev.length){
    if(prev.from&&tableAt(state,prev.from-1))return below(view,prev.from-1,2)
    return move(view,prev.from)
  }
  return move(view,line.from,line.from,1)
}

export function exitTable(view,from,to,direction){
  const {state}=view
  if(state.readOnly||view.composing||to>state.doc.length)return false
  const table=tableAt(state,to)
  if(!table||table.from!==from)return false
  if(direction<0)return above(view,tableMarker(state,table)?.start??from)
  return below(view,to,2)
}

export function exitEmbed(view,from,to,direction){
  const {state}=view
  if(state.readOnly||view.composing||to>state.doc.length)return false
  const fence=fenceAt(state,from)
  if(fence?.from!==from||fence.to!==to||fence.getChildren('CodeMark').length!==2)return false
  return direction<0?above(view,from):below(view,to)
}

function blockAt(state,line){
  const tree=ensureSyntaxTree(state,line.to,15)||syntaxTree(state)
  const node=tree.topNode.childBefore(line.to)
  if(!node)return null
  if(node.name==='Table')return {from:tableMarker(state,node)?.start??node.from,to:node.to,table:true}
  if(node.name==='CodeBlock'||node.name==='FencedCode'&&node.getChildren('CodeMark').length===2||
     node.name==='HorizontalRule')return node
  if(node.name==='Paragraph'){
    const picture=node.getChildren('Image').find(n=>n.from===line.from&&n.to===line.to)
    if(picture)return picture
    if(/^(?:\$\$|\\\[)|(?:\$\$|\\\])$/.test(line.text)){
      return mathSpans(state.sliceDoc(node.from,node.to)).map(s=>({from:node.from+s.from,to:node.from+s.to}))
        .find(s=>(s.to===line.to||s.from===line.from)&&state.doc.lineAt(s.from).from===s.from&&state.doc.lineAt(s.to).to===s.to)
    }
  }
  return null
}

// Kept as the explicit footer action for code blocks.
export function writeBelowCode(view){
  const {state}=view,{doc}=state
  if(state.readOnly||view.composing)return false
  let row=doc.line(doc.lines)
  while(row.number>1&&!row.length)row=doc.line(row.number-1)
  const code=fenceAt(state,row.to)
  if(!code||code.to!==row.to)return false
  if(code.name==='FencedCode'&&code.getChildren('CodeMark').length!==2)return false
  return row.to===doc.length?below(view,row.to):move(view,doc.length)
}

// An explicit click on a separator or a cursor restored into it must also
// be safe for paste, typing, and input methods. Source mode omits this filter.
export const tableBoundary=EditorState.transactionFilter.of(tr=>{
  const state=tr.startState
  if(!tr.docChanged||state.readOnly||tr.annotation(Transaction.remote)||state.selection.ranges.length!==1||
     !state.selection.main.empty||!(tr.isUserEvent('input')||tr.isUserEvent('delete'))||tr.isUserEvent('input.table'))return tr
  let change,count=0
  tr.changes.iterChanges((from,to,_a,_b,insert)=>{change={from,to,insert};count++})
  if(count!==1)return tr
  const {from,to,insert}=change
  if(!from)return tr
  const row=state.doc.lineAt(from)
  if(row.length){
    // A cursor reached with horizontal movement can sit at the widget's
    // exact end. Plain typing there must not extend its final cell.
    if(from===row.to&&from===to&&insert.line(1).length&&tableAt(state,from))
      return [tr,{changes:{from,insert:'\n\n'},sequential:true}]
    return tr
  }
  if(!tableAt(state,from-1))return tr
  if(from===to&&insert.line(1).length)return [tr,{changes:{from,insert:'\n'},sequential:true}]
  if(to===from+1&&!insert.length&&state.doc.lineAt(to).length)return {selection:{anchor:from}}
  return tr
})

export function downFromClosingLine(view){
  const {state}=view,{doc,selection}=state
  if(selection.ranges.length!==1||!selection.main.empty||selection.main.head<doc.line(doc.lines).from)return false
  const close=fenceAt(state,doc.length)?.getChildren('CodeMark')[1]
  return !!close&&close.from>=doc.line(doc.lines).from&&writeBelowCode(view)
}

export function leaveBlock(view,direction){
  const {state}=view,{doc,selection}=state
  if(state.readOnly||view.composing||selection.ranges.length!==1||!selection.main.empty)return false
  const {head}=selection.main,line=doc.lineAt(head),up=direction<0
  if(!up&&downFromClosingLine(view))return true
  const block=blockAt(state,line)
  if(!block)return false
  if(block.table&&(head===block.to||head===line.from&&line.from===block.from))
    return up?above(view,block.from):below(view,block.to,2)
  if(block.name==='FencedCode'&&line.from>block.from&&line.to<block.to){
    const body=codeRange(state,head)
    if(!body||line.number!==doc.lineAt(up?body.from:body.to).number)return false
    // A long line may have more than one visual row.
    if(view.moveVertically&&doc.lineAt(view.moveVertically(selection.main,!up).head).number===line.number)return false
    return up?above(view,block.from):below(view,block.to)
  }
  if(up&&line.from===block.from&&line.number===1)return above(view,block.from)
  if(!up&&line.to===block.to&&line.to===doc.length)return below(view,block.to)
  return false
}

export function bindBlockExit(view,surface,ctx){
  function press(e){
    if(ctx.current.sourceMode||e.defaultPrevented||e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey||
      view.state.readOnly||view.composing)return
    const {state,contentDOM}=view,{doc}=state
    const line=e.target.closest('.cm-line')
    if(line?.parentElement===contentDOM){
      // The first blank line is part of the Markdown table separator.
      const row=doc.lineAt(view.posAtDOM(line))
      if(row.length||!row.from)return
      if(tableAt(state,row.from-1))below(view,row.from-1,2)
      else{
        const next=syntaxTree(state).topNode.childAfter(row.to)
        const marker=next?.name==='Table'&&tableMarker(state,next)
        if(!marker||marker.start>=row.from)return
        above(view,marker.start)
      }
    }else{
      if(!e.target.contains(contentDOM))return
      const first=contentDOM.firstElementChild,last=contentDOM.lastElementChild
      if(!first||!last)return
      const edge=e.target===contentDOM&&Array.from(contentDOM.querySelectorAll(':scope > .live-widget')).find(el=>{
        if(el.kind!=='table')return false
        const distance=e.clientY-el.getBoundingClientRect().bottom
        return distance>=0&&distance<=6
      })
      if(edge){
        if(!exitTable(view,+edge.dataset.start,+edge.dataset.end,1))return
      }else if(!view.viewport.from&&e.clientY<first.getBoundingClientRect().top){
        const block=blockAt(state,doc.line(1))
        if(!block||block.from!==0)return
        above(view,0)
      }else{
        if(view.viewport.to<doc.length||e.clientY<last.getBoundingClientRect().bottom)return
        let row=doc.line(doc.lines)
        while(row.number>1&&!row.length)row=doc.line(row.number-1)
        const block=blockAt(state,row)
        if(block&&block.to===row.to){
          const need=block.table?2:1
          if(doc.length-row.to<need)below(view,row.to,need)
          else move(view,doc.length)
        }else{
          if(!surface.querySelector('.table-block :focus')&&!fenceAt(state,state.selection.main.head))return
          if(fenceAt(state,doc.length))return
          move(view,doc.length)
        }
      }
    }
    e.preventDefault()
    e.stopPropagation()
  }
  surface.addEventListener('mousedown',press,true)
  return ()=>surface.removeEventListener('mousedown',press,true)
}
