import {markdownLanguage} from '@codemirror/lang-markdown'

const protectedNodes=new Set(['FencedCode','CodeBlock','InlineCode','Image','Autolink','URL','HTMLBlock','HTMLTag','CommentBlock','LinkReference'])
const pairs={'$':'$','$$':'$$','\\(':'\\)','\\[':'\\]'}
const displayMarker=mark=>mark==='$$'||mark==='\\['

// Find delimiters before Markdown can interpret TeX commands as escapes,
// underscores as emphasis or matrix rows as line breaks. All positions are
// offsets in the original string. No source or whitespace is rewritten.
export function mathSpans(text,tree,skipTables=false){
  if(!text||!/\$|\\(?:\[|\()/.test(text))return []
  const excluded=[]
  if(tree||/[`~<]|\[|(?:^|\n)(?: {4}|\t)|https?:/.test(text)){
    const syntax=tree||markdownLanguage.parser.parse(text)
    syntax.iterate({enter({name,from,to,node}){
      // Markdown calls bare [x] a Link, even in \\sqrt[3] and \\left[x\\right].
      if(protectedNodes.has(name)||name==='Link'&&node.getChild('URL')||skipTables&&name==='Table'){
        excluded.push([from,to])
        return false
      }
    }})
  }
  const result=[]
  let start=null,index=0
  for(const match of text.matchAll(/\\+(?:\$+|[()[\]])|\$+/g)){
    const token=match[0],n=token.match(/^\\*/)[0].length
    const dollar=token[n]==='$'
    if(dollar?n%2===1:n%2===0)continue
    const at=match.index+n-(dollar?0:1)
    let end=match.index+token.length,mark=text.slice(at,end)
    const adjacent=mark==='$$'&&start?.open==='$'&&start.pos<at&&
      !/\s/.test(text[at-1])&&/\S/.test(text[end]||'')&&!text.slice(start.pos,at).includes('\n')
    if(adjacent){mark='$';end--}
    if(dollar&&mark.length>2){start=null;continue}
    while(index<excluded.length&&excluded[index][1]<=at)index++
    const guard=excluded[index]
    if(guard&&guard[0]<end){start=null;continue}
    if(start&&(at-start.pos>32768||start.index!==index))start=null
    if(start){
      const {from,open,pos}=start
      const display=displayMarker(open)
      const body=text.slice(pos,at)
      const multi=body.includes('\n')
      const validLine=!multi||display&&!/\n[ \t\r]*(?:\n|#{1,6}[ \t]|\|.*\|\s*\n[| :-]+\|)/.test(body)
      if(mark===pairs[open]&&validLine&&body.trim()&&
        (open!=='$'||(!/\s$/.test(body)&&!/\d/.test(text[end]||'')&&!/^\d[\d,.]*[，。：、；！？]/.test(body)))&&
        (!multi||!text.slice(end).match(/^[ \t]*[^\s]/))){
        result.push({from,to:end,value:body.trim(),display,open,close:mark})
        start=adjacent?{from:end,open:'$',pos:end+1,index}:null
        continue
      }
      // A second opener is a recovery point. An unfinished example must
      // not consume a subsequent formula, heading or fenced code sample.
      if(!validLine||dollar||pairs[mark])start=null
    }
    if(!start&&pairs[mark]&&(mark!=='$'||!/\s/.test(text[end]||''))){
      start={from:at,open:mark,pos:end,index}
    }
  }
  return result
}


// Let the Markdown parser handle everything around the formula. Substituting
// equal-width tokens for this parse keeps UTF-16 offsets correct for other
// Markdown extensions. If a token is absorbed into a non-text attribute, fall
// back to the unchanged source rather than leaking it into a document.
export function parseFormulaTree(parse,source,makeNode){
  const matches=mathSpans(source)
  if(!matches.length)return parse(source)
  let marker=0xe000
  while(marker<0xf8ff&&source.includes(String.fromCharCode(marker)))marker++
  if(marker===0xf8ff)return parse(source)
  const token=String.fromCharCode(marker),pattern=new RegExp(token+'(\\d+)'+token,'g')
  const parts=[]
  let offset=0
  for(const {from,to} of matches){
    parts.push(source.slice(offset,from),token+'0'.repeat(to-from-2)+token)
    offset=to
  }
  parts.push(source.slice(offset))
  const tree=parse(parts.join(''))
  let index=0,valid=true
  function restore(node){
    if(!node.children)return
    node.children=node.children.flatMap(child=>{
      if(child.type!=='text'||!child.value.includes(token)){
        restore(child)
        return [child]
      }
      const nodes=[]
      let last=0
      for(const m of child.value.matchAll(pattern)){
        const span=matches[index++]
        if(!span||m[0].length!==span.to-span.from||span.from<child.position?.start.offset||span.to>child.position?.end.offset){
          valid=false
          return [child]
        }
        if(m.index>last)nodes.push({type:'text',value:child.value.slice(last,m.index)})
        nodes.push(makeNode(span))
        last=m.index+m[0].length
      }
      if(last<child.value.length)nodes.push({type:'text',value:child.value.slice(last)})
      return nodes
    })
  }
  restore(tree)
  return valid&&index===matches.length?tree:parse(source)
}

