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
  range.selectNodeContents(element)
  const selection=window.getSelection()
  selection.removeAllRanges()
  selection.addRange(range)
  return true
}

export function selectLocal(){
  const active=document.activeElement
  if(regions.has(active))return regions.get(active)()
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
  if((event.metaKey||event.ctrlKey)&&event.key?.toLowerCase()==='a'&&!event.altKey&&!event.shiftKey&&selectLocal()){
    event.preventDefault()
    event.stopPropagation()
  }
},true)
