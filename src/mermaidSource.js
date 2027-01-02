// Use the Markdown parser's fence boundaries. Backticks in literal examples,
// unfinished fences and quote/list markers must not become diagram text.
export function isMermaid(info){
  return /^\s*(?:mermaid|\{\.mermaid\})(?:\s|$)/i.test(info||'')
}

export function diagramSource(state,node){
  const info=node.getChild('CodeInfo')
  if(!info||!isMermaid(state.sliceDoc(info.from,info.to))||node.getChildren('CodeMark').length!==2)return null
  return node.getChildren('CodeText').map(({from,to})=>state.sliceDoc(from,to)).join('').trim()
}

export function diagramIssue(source){
  if(!source)return 'empty'
  if(source.length>12000)return 'size'
  if(/^---[ \t]*(?:\r?\n|$)|%%\s*\{/.test(source))return 'config'
  return null
}
