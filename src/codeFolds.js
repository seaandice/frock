import {recall,remember} from './readingPosition.js'

// Identify a block across modes and edits to nearby prose without copying source
// into reading preferences. Equal snippets in one note get separate controls.
export function codeFoldKey(language,body,seen){
  const name=(language||'').trim().split(/\s+/,1)[0].toLowerCase()
  const value=name+'\n'+body.replace(/\r\n?/g,'\n')
  let hash=2166136261
  for(let i=0;i<value.length;i++)hash=Math.imul(hash^value.charCodeAt(i),16777619)
  const id=(hash>>>0).toString(36)+'-'+value.length
  const occurrence=seen.get(id)||0
  seen.set(id,occurrence+1)
  return id+'-'+occurrence
}

export function isCodeFolded(fileKey,key){
  return !!recall(fileKey).foldedCode?.includes(key)
}

export function setCodeFolded(fileKey,key,folded){
  const hidden=new Set(recall(fileKey).foldedCode)
  if(folded)hidden.add(key)
  else hidden.delete(key)
  remember(fileKey,{foldedCode:[...hidden]})
}

// Use the parser's closing mark rather than scanning for the next backticks.
// Unfinished fences may include the rest of the note and must never be hidden.
export function codePanel(state,node,seen){
  const fenced=node.name==='FencedCode'
  if(fenced&&node.getChildren('CodeMark').length!==2)return null
  const first=state.doc.lineAt(node.from),last=state.doc.lineAt(node.to)
  const info=node.getChild('CodeInfo')
  const language=info?state.sliceDoc(info.from,info.to):''
  const lines=fenced?last.number-first.number-1:last.number-first.number+1
  const body=fenced?(lines?state.sliceDoc(first.to+1,last.from-1):''):state.sliceDoc(node.from,node.to)
  const key=codeFoldKey(language,body,seen)
  return {key,language,lines,from:first.from,to:last.to,header:first.to}
}
