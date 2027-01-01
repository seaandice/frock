import {fenceSuffix} from './mogeText.js'

// These two card fields are plain textareas. Keep all ordinary input and
// native undo in WebKit, and never rewrite the card when it is merely opened.
const pending=new WeakMap()
export function cardFenceEdit(text,pos,key,paste){
  const lineStart=pos?text.lastIndexOf('\n',pos-1)+1:0
  const before=text.slice(0,lineStart),prefix=text.slice(lineStart,pos),right=text.slice(pos)
  if(paste!=null){
    if(prefix||!/^ {0,3}(?:`{3,}|~{3,})/.test(paste)||fenceSuffix(before))return
    const suffix=fenceSuffix(paste)
    if(!suffix)return
    const insert=paste+suffix+(right&&!right.startsWith('\n')?'\n':'')
    return {insert,caret:pos+paste.length}
  }
  if(!/^ {0,3}(?:``|~~)$/.test(prefix)||prefix.at(-1)!==key)return
  const marker=prefix+key,open=fenceSuffix(before)
  if(open){
    if(open.trim()===marker.trim()&&right.split('\n',2)[1]===marker&&right.startsWith('\n'))
      return {from:lineStart,to:pos+1,insert:'',caret:lineStart+marker.length}
    return
  }
  const insert=key+'\n'+marker+(right&&!right.startsWith('\n')?'\n':'')
  return {insert,caret:pos+1}
}

export function cardFenceInput(e){
  if(e.defaultPrevented||e.nativeEvent.isComposing||e.keyCode===229)return
  const field=e.currentTarget,{value,selectionStart:pos,selectionEnd:end}=field
  if(field.readOnly||pos!==end)return
  const paste=e.type==='paste'?e.clipboardData?.getData('text/plain')?.replace(/\r\n?/g,'\n'):null
  if(paste==null&&(e.shiftKey&&e.key!=='~'||e.altKey||e.ctrlKey||e.metaKey))return
  const pair=pending.get(field)
  if(e.key==='Backspace'&&pair&&pair.text===value&&pair.caret===pos){
    pending.delete(field)
    field.setSelectionRange(pos-1,pos-1+pair.insert.length)
    if(document.execCommand('delete'))e.preventDefault()
    else field.setSelectionRange(pos,pos)
    return
  }
  if(!paste&&e.key!=='`'&&e.key!=='~')return
  const change=cardFenceEdit(value,pos,e.key,paste)
  if(!change)return
  if(!change.insert){
    field.setSelectionRange(change.from,change.to)
    if(!document.execCommand('delete')){field.setSelectionRange(pos,pos);return}
  }else if(!document.execCommand('insertText',false,change.insert))return
  e.preventDefault()
  field.setSelectionRange(change.caret,change.caret)
  if(!paste&&change.insert)pending.set(field,{...change,text:field.value})
}
