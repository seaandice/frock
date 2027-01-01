import {t} from './i18n.js'
import {unified} from 'unified'
import parse from 'remark-parse'
import gfm from 'remark-gfm'
import {mathSpans,parseFormulaTree} from './mathSyntax.js'

const parser=unified().use(parse).use(gfm)

// Only the parser sees these placeholders. Equal UTF-16 lengths keep every
// image, table cell and task offset pointing into the original Markdown.
// Treat a standalone display expression as a paragraph boundary, including
// without blank lines. An unmatched delimiter remains ordinary text.
function maskMath(text,formulas,standalone){
  if(!formulas.length)return text
  let pos=0
  const parts=[]
  for(const {from,to,display} of formulas){
    const ownLine=standalone&&display&&
      /(?:^|\n) {0,3}$/.test(text.slice(Math.max(0,from-4),from))&&
      /^[ \t\r]*(?:\n|$)/.test(text.slice(to))
    if(ownLine)standalone.add(from)
    parts.push(text.slice(pos,from),ownLine?'***'.padEnd(to-from):'x'.repeat(to-from))
    pos=to
  }
  return parts.join('')+text.slice(pos)
}
function headingText(node){
  return node.children?.map(headingText).join('')??node.value??node.alt??''
}
export function titleOf(node){
  return headingText(node).replace(/==([^=\n]+)==/g,'$1').trim()||t('未命名标题','Untitled heading')
}
export function blocks(text){
  const result=[]
  const standalone=new Set()
  const masked=maskMath(text,mathSpans(text),standalone)
  const nodes=parser.parse(masked).children
  let marker
  for(const node of nodes){
    const start=node.position.start.offset,end=node.position.end.offset
    const raw=text.slice(start,end)
    const found=raw.match(/^<!--\s*moge:table=([a-f0-9]{32})\s*-->$/)
    if(found){marker={id:'table-'+found[1],start};continue}
    const block={start,end,raw,type:node.type,level:node.depth}
    if(standalone.has(start))block.type='math'
    if(node.type==='heading'){
      const heading=masked.slice(start,end)===raw?node:
        parseFormulaTree(s=>parser.parse(s),raw,({value})=>({type:'inlineMath',value})).children[0]
      block.title=titleOf(heading)
    }
    if(node.type==='list'){
      block.tasks=[]
      const visit=entry=>{
        if(entry.type==='listItem'&&typeof entry.checked==='boolean'){
          const offset=entry.position.start.offset
          const match=/^(?:[-+*]|\d+[.)])[ \t]+\[[xX ]\]/.exec(text.slice(offset,entry.position.end.offset))
          if(match)block.tasks.push(offset+match[0].length-2)
        }
        entry.children?.forEach(visit)
      }
      visit(node)
    }
    if(node.type==='code')block.fence=fencedCode(raw)
    if(node.type==='table'){
      block.id=marker?.id
      // New text above a table must precede the hidden child-document ID.
      if(marker)block.markerStart=marker.start
      block.align=[...node.align]
      block.cells=node.children.map(row=>row.children.map(cell=>{
        const first=cell.children[0],last=cell.children.at(-1)
        if(first)return [first.position.start.offset-start,last.position.end.offset-start]
        const offset=cell.position.start.offset
        const pos=offset-start+Number(text[offset]==='|')
        return [pos,pos]
      }))
      block.rows=node.children.map(row=>row.children.map(cell=>{
        const first=cell.children[0],last=cell.children.at(-1)
        return first?text.slice(first.position.start.offset,last.position.end.offset).replace(/\\\|/g,'|'):''
      }))
      const width=Math.max(block.align.length,...block.rows.map(row=>row.length))
      while(block.align.length<width)block.align.push(null)
      for(const row of block.rows)while(row.length<width)row.push('')
    }
    result.push(block)
    marker=null
  }
  return result
}
// Keep neighboring cells and delimiters byte-for-byte intact while typing.
export function updateCell(block,r,c,value){
  const range=block.cells?.[r]?.[c]
  if(!range)return null
  const [from,to]=range
  const content=value.replace(/\r?\n/g,' ').replace(/\|/g,'\\|')
  return block.raw.slice(0,from)+content+block.raw.slice(to)
}
export function serialize(rows,align){
  const line=cells=>'| '+cells.map(v=>v.replace(/\r?\n/g,' ').replace(/\|/g,'\\|')).join(' | ')+' |'
  return [line(rows[0]),line(align.map(a=>({left:':---',right:'---:',center:':---:'})[a]||'---')),...rows.slice(1).map(line)].join('\n')
}
export function childLink(value,owner){
  const m=value.match(/^\[.*\]\((.+)\)$/)
  if(!m)return
  try{
    const parts=decodeURIComponent(m[1]).replace(/^\.\//,'').split('/')
    if(parts.length!==3||!parts[0].endsWith('.cells')||!/^table-[0-9a-f]{32}$/.test(parts[1])||!/^[^/\\]+\.md$/i.test(parts[2]))return
    return {path:[...owner.split('/').slice(0,-1),...parts].join('/'),table:parts[1],name:parts[2]}
  }catch{return}
}
export function formatText(action,selected){
  const [before,after,placeholder]={
    heading:['## ','',t('小标题','Heading')],bold:['**','**',t('加粗文字','Bold text')],italic:['*','*',t('斜体文字','Italic text')],
    code:['`','`',t('代码','Code')],list:['- ','',t('列表项','List item')],quote:['> ','',t('引用内容','Quote')],
    link:['[','](https://example.com)',t('链接文字','Link text')]
  }[action]
  const value=selected||placeholder
  return {value:before+value+after,offset:before.length,length:value.length}
}

// Keep the original language and delimiters unless explicitly edited or widened.
export function fencedCode(raw){
  const first=/^( {0,3})(`{3,}|~{3,})([^\r\n]*)(\r?\n|$)/.exec(raw)
  if(!first||(first[2][0]==="`"&&first[3].includes("`")))return null
  const [,indent,marker,info,eol]=first
  const rest=raw.slice(first[0].length)
  const closing=new RegExp('^ {0,3}'+marker[0]+'{'+marker.length+',}[ \\t]*$')
  const last=rest.slice(rest.lastIndexOf('\n')+1)
  const closed=closing.test(last)
  const body=closed?rest.slice(0,rest.length-last.length).replace(/\r?\n$/,''):rest
  return {body:body.replace(/\r\n/g,"\n"),closed,marker,info,encode(value,label=info){
    let width=marker.length
    for(const line of value.split(/\r?\n/)){
      const match=/^ {0,3}(`+|~+)[ \t]*$/.exec(line)
      if(match?.[1][0]===marker[0])width=Math.max(width,match[1].length+1)
    }
    const fence=marker[0].repeat(width),nl=eol||'\n'
    const end=closed&&width===marker.length?last:indent+fence
    return indent+fence+label+nl+value.replace(/\r?\n/g,nl)+nl+end
  }}
}

// Supply a closing line only for newly typed/pasted Markdown or an explicit
// insertion after an incomplete block. Reading a file never changes its text.
export function fenceSuffix(text){
  if(!/^ {0,3}(?:`{3,}|~{3,})/m.test(text))return ''
  const fence=blocks(text).at(-1)?.fence
  if(!fence||fence.closed)return ''
  return (text.endsWith('\n')?'':text.includes('\r\n')?'\r\n':'\n')+fence.marker
}

export function fenceShortcut(line){
  const normalized=line.replace(/^( {0,3})(?:···|｀｀｀)(?=[\w+#. -]*$)/,'$1```')
  return !normalized.includes('\n')&&fencedCode(normalized)
}

export function codeInsertion(left,raw,right){
  const before=left+fenceSuffix(left)
  const nl=(left+right).includes('\r\n')?'\r\n':'\n'
  const prefix=before.trim()?nl.repeat(Math.max(0,2-before.replace(/\r/g,'').match(/\n*$/)[0].length)):''
  const suffix=right.trim()?nl.repeat(Math.max(0,2-right.replace(/\r/g,'').match(/^\n*/)[0].length)):''
  const original=before+prefix+raw+suffix+right
  const start=before.length+prefix.length
  const list=blocks(original)
  const index=list.findIndex(b=>b.fence&&b.start===start+raw.search(/\S/))
  if(index<0)return null
  const {start:a,end, fence}=list[index]
  return {key:'code'+index,original,start:a,end,code:fence,autoFocus:true}
}

// Use the same Markdown grammar for the active paragraph and the reading view.
// Every range is a UTF-16 offset into the original string, including delimiters.
export function proseSpans(text){
  const result=[]
  if(!/[*_~\x60=$[>#\\-]/.test(text))return result
  const formulas=mathSpans(text)
  const masked=maskMath(text,formulas)
  for(const span of formulas){
    const {from,to,open,close}=span
    result.push({...span,kind:'math',a:from+open.length,b:to-close.length})
  }
  const kinds={strong:'bold',emphasis:'italic',delete:'strike',inlineCode:'inline',link:'link'}
  function visit(node){
    if(!node.position)return
    const from=node.position.start.offset,to=node.position.end.offset
    const kind=kinds[node.type]
    const raw=masked.slice(from,to)
    if(node.type==='image'){
      result.push({kind:'image',from,to,src:node.url,alt:node.alt,title:node.title})
    }else if(kind){
      const width=node.type==='inlineCode'?raw.match(/^`+/)?.[0].length:0
      const a=width?from+width:node.children?.[0]?.position.start.offset
      const b=width?to-width:node.children?.at(-1)?.position.end.offset
      if(a!=null&&b>a)result.push({kind,from,to,a,b,value:node.value})
    }else if(node.type==='text'){
      for(const match of raw.matchAll(/==([^=\n]+)==/g)){
        const start=from+match.index,end=start+match[0].length
        result.push({kind:'highlight',from:start,to:end,a:start+2,b:end-2})
      }
    }else if(['heading','listItem','blockquote'].includes(node.type)){
      const prefix=/^(?:#{1,6}[ \t]+|>+[ \t]*|(?:[-+*]|\d+[.)])[ \t]+(?:\[[ xX]\][ \t]+)?)/.exec(raw)
      if(prefix)result.push({kind:'prefix',from,to:from+prefix[0].length})
    }
    node.children?.forEach(visit)
  }
  for(const node of parser.parse(masked).children)visit(node)
  return formulas.length?result.sort((a,b)=>a.from-b.from):result
}

// Return inside a display formula is a TeX newline, not a paragraph split.
// Pair a newly typed opener without capturing any text to the right.
export function classicMathBreak(text,pos){
  if(!text.includes('$$')&&!text.includes('\\['))return
  const start=text.lastIndexOf('\n',pos-1)+1
  const marker=/^ {0,3}(\$\$|\\\[)$/.exec(text.slice(start,pos))?.[1]
  const span=mathSpans(text).find(s=>s.display&&s.from<pos&&pos<=s.to)
  if(span){
    if(pos<span.from+span.open.length||pos>span.to-span.close.length)return
    return {from:pos,to:pos,insert:'\n',anchor:pos+1}
  }
  if(!marker)return
  const close=marker==='$$'?'$$':'\\]'
  const tail=text.slice(pos)
  if(tail.trimStart().startsWith(close))return {from:pos,to:pos,insert:'\n',anchor:pos+1}
  return {from:pos,to:pos,insert:'\n\n'+close+(tail&&!tail.startsWith('\n')?'\n':''),anchor:pos+1}
}
