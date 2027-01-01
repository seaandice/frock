import {blocks} from './mogeText.js'

export function tableMarkerId(raw){
  const match=raw?.match(/^<!--\s*moge:table=([a-f0-9]{32})\s*-->[ \t]*$/)
  return match?'table-'+match[1]:undefined
}

// Both editors pass the bounds of a verified top-level table, including its
// own optional cell-document marker. Keep extra newlines and CRLF intact.
export function tableRemovalRange(text,start,end){
  const from=text.lastIndexOf('\n',start-1)+1
  if(text.slice(from,start).trim())return null
  const to=end+text.slice(end).match(/^[ \t]*/)[0].length
  if(to<text.length&&!/^\r?\n/.test(text.slice(to)))return null
  const before=text.slice(Math.max(0,from-4),from).match(/(?:\r?\n){0,2}$/)[0]
  const after=text.slice(to).match(/^(?:\r?\n){0,2}/)[0]
  if(to+after.length===text.length){
    // At EOF preserve a final newline if the note had one.
    const keep=after&&from>before.length?after.match(/\r?\n$/)[0].length:0
    return {from:from-before.length,to:to+after.length-keep}
  }
  if(!from)return {from,to:to+after.length}
  // With only one newline above, retain one below to keep paragraphs separate.
  const trim=/^\r?\n$/.test(before)?after.replace(/\r?\n$/,''):after
  return {from,to:to+trim.length}
}

export function classicTableRemoval(text,from,block){
  const current=blocks(text).find(b=>b.start===from)
  if(current?.type!=='table'||current.raw!==block.raw||current.id!==block.id)return null
  return tableRemovalRange(text,current.markerStart??from,current.end)
}
