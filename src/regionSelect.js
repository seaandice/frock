import {EditorView} from '@codemirror/view'
import {selectAll} from '@codemirror/commands'

// WebKit sometimes leaves an extra empty line when the native text insertion
// replaces a multi-line DOM selection. Keep the change in CodeMirror's history.
export const replaceSelectedCode=EditorView.domEventHandlers({
  beforeinput(event,view){
    const {state}=view
    if(state.readOnly||event.isComposing||view.composing||!event.cancelable||
      event.inputType!=='insertText'||event.data==null)return false
    const {from,to}=state.selection.main
    if(from!==0||to!==state.doc.length||state.doc.lines<2)return false
    view.dispatch(state.replaceSelection(event.data),{userEvent:'input.type',scrollIntoView:true})
    return true
  }
})

const regions=new WeakMap()
export function bindRegion(element,select){
  regions.set(element,select)
  return ()=>regions.delete(element)
}

export function selectRegion(element){
  if(!element)return false
  const input=element.querySelector('.inline-cell-input')
  if(input)input.blur()
  element.focus({preventScroll:true})
  const range=document.createRange()
  // Selecting the outer pre in WebKit appends a paragraph break to copied code.
  range.selectNodeContents(element.matches('.note-code pre')?element.querySelector('code')||element:element)
  const selection=window.getSelection()
  selection.removeAllRanges()
  selection.addRange(range)
  return true
}

export function selectLocal(){
  const active=document.activeElement
  if(regions.has(active))return regions.get(active)()
  // Milkdown mounts and recycles its own CodeMirror views as blocks scroll.
  if(active?.matches('.milkdown-code-block .cm-content')){
    const view=EditorView.findFromDOM(active)
    if(view)return selectAll(view)
  }
  if(active?.matches('textarea,input')){
    if(active.matches('.inline-cell-input')){
      if(active.selectionStart===0&&active.selectionEnd===active.value.length){
        const table=active.closest('.table-scroll')
        active.blur()
        requestAnimationFrame(()=>{if(table?.isConnected)selectRegion(table)})
      }else active.select()
      return true
    }
    if(active.matches('.moge-dialog textarea,.block-input,.markdown-source')){
      active.select()
      return true
    }
    return false
  }
  const scope=active?.closest('.note-code,.note-grid,.moge-layout .table-block')
  if(!scope)return false
  if(scope.matches('.note-code'))return selectRegion(scope.querySelector('pre'))
  return selectRegion(scope.querySelector(':scope > .table-scroll, :scope > table')||scope)
}

window.frockSelectLocal=selectLocal
window.addEventListener('keydown',event=>{
  if(event.defaultPrevented||event.isComposing||event.keyCode===229)return
  if((event.metaKey||event.ctrlKey)&&event.key?.toLowerCase()==='a'&&!event.altKey&&!event.shiftKey&&selectLocal()){
    event.preventDefault()
    event.stopPropagation()
  }
},true)
