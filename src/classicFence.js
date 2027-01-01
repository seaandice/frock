import {blocks,fenceShortcut,fenceSuffix} from './mogeText.js'

// While an opener is being typed the classic editor shows one field, but
// autosave and blur already need a closed block before any pre-existing prose.
export function classicDraft(value,at=value.length){
  let closing=fenceSuffix(value)
  if(!closing)return {raw:value,closing:'',closingAt:undefined}
  const prefix=value.slice(0,at)
  if(at<value.length&&fenceSuffix(prefix)){
    const tail=value.slice(at)
    closing=fenceSuffix(prefix)+'\n'.repeat(Math.max(0,2-tail.match(/^\n*/)[0].length))
    return {raw:prefix+closing+tail,closing,closingAt:at}
  }
  return {raw:value+closing,closing,closingAt:value.length}
}

export function classicOpener(value,cursor){
  const before=value.slice(0,cursor)
  const start=before.lastIndexOf('\n')+1
  const line=before.slice(start),fence=fenceShortcut(line)
  if(!fence)return
  const left=value.slice(0,start)
  if(fenceSuffix(left))return
  const current=blocks(value).find(b=>b.start===start+line.search(/\S/))
  if(current?.fence?.closed)return
  return {left,raw:fence.encode(''),right:value.slice(cursor)}
}
