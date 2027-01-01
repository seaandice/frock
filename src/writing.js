import {t} from './i18n.js'

// Count Han characters and letter/number runs. Never serialize a rendered DOM back to Markdown.
export function countWords(text){
  const visible=text.replace(/<!--[\s\S]*?-->/g,'').replace(/\]\([^\n)]*\)/g,']').replace(/^ {0,3}(?:`{3,}|~{3,}).*$/gm,'')
  return visible.match(/\p{Script=Han}|(?:(?!\p{Script=Han})[\p{L}\p{N}])+/gu)?.length??0
}

// CodeMirror counts CRLF as one position. Keep source ranges in original file offsets.
export function inputText(text){
  return text.replace(/\r\n?/g,'\n')
}
export function sourceOffset(raw,pos){
  if(!raw.includes('\r'))return pos
  for(let i=0;i<pos&&i<raw.length;i++){
    if(raw[i]==='\r'&&raw[i+1]==='\n'){pos++;i++}
  }
  return pos
}

const wrappers=()=>({
  bold:['**','**',t('加粗文字','Bold text')], italic:['*','*',t('斜体文字','Italic text')], strike:['~~','~~',t('删除文字','Strikethrough')],
  code:['`','`',t('代码','Code')], highlight:['==','==',t('高亮文字','Highlighted text')], link:['[','](https://example.com)',t('链接文字','Link text')]
})
export function formatRange(text,start,end,action){
  let from=start,to=end
  const selected=text.slice(start,end)
  const wrapper=wrappers()[action]
  if(wrapper){
    const [open,close,hint]=wrapper
    const plain=selected||hint
    if(start>=open.length&&text.slice(start-open.length,start)===open&&text.startsWith(close,end)){
      return {from:start-open.length,to:end+close.length,insert:selected,anchor:start-open.length,head:end-open.length}
    }
    if(selected.startsWith(open)&&selected.endsWith(close)&&selected.length>open.length+close.length){
      const insert=selected.slice(open.length,-close.length)
      return {from,to,insert,anchor:from,head:from+insert.length}
    }
    const link=action==='link'&&selected
    const anchor=start+open.length+(link?plain.length+2:0)
    return {from,to,insert:open+plain+close,anchor,head:anchor+(link?close.length-3:plain.length)}
  }
  from=text.lastIndexOf('\n',Math.max(0,start-1))+1
  if(!start)from=0
  const stop=text.indexOf('\n',end>start&&text[end-1]==='\n'?end-1:end)
  to=stop<0?text.length:stop
  const lines=text.slice(from,to).split('\n')
  const heading=/^h[0-6]$/.test(action)
  const prefix=heading?(action==='h0'?'':'#'.repeat(+action[1])+' '):
    {quote:'> ',list:'- ',number:'1. ',task:'- [ ] '}[action]
  if(prefix===undefined)return null
  const remove=prefix&&lines.every(line=>action==='number'?/^\d+\. /.test(line):line.startsWith(prefix))
  let first=0
  const insert=lines.map((line,i)=>{
    const body=line.replace(/^ {0,3}(?:#{1,6}[ \t]+|>[ \t]?|(?:[-+*]|\d+[.)])[ \t]+(?:\[[ xX]\][ \t]+)?)/,'')
    const marker=remove?'':action==='number'?(i+1)+'. ':prefix
    if(i===0)first=marker.length-(line.length-body.length)
    return marker+body
  }).join('\n')
  const head=from+insert.length
  const pos=Math.min(head,Math.max(from,start+first))
  return {from,to,insert,anchor:start===end?pos:from,head:start===end?pos:head}
}

// A hanging task list continues as unchecked, even if the previous item is complete.
export function lineBreak(before,shift){
  const line=before.slice(before.lastIndexOf('\n')+1)
  if(shift)return {insert:'  \n'}
  const list=/^([ \t]*)([-+*]|(\d+)([.)]))[ \t]+(\[[xX ]\][ \t]+)?(.*)$/.exec(line)
  const quote=/^([ \t]*(?:>[ \t]*)+)(.*)$/.exec(line)
  if(list||quote){
    if(!(list?list[6]:quote[2]).trim())return {remove:line.length,insert:'\n'}
    if(quote)return {insert:'\n'+quote[1].trimEnd()+' '}
    const marker=list[3]?String(Number(list[3])+1)+list[4]:list[2]
    return {insert:'\n'+list[1]+marker+' '+(list[5]?'[ ] ':'')}
  }
  if(/^(?: {4}|\t)/.test(line))return {insert:'\n'+line.match(/^[ \t]+/)[0]}
  return {insert:'\n\n'}
}
