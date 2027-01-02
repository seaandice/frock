// A div wraps CJK text at slightly different offsets than WebKit's textarea.
// A matching wrap=hard field exposes the browser's visual lines in FormData.
// The inert form is never submitted and the real editor stays untouched.
function onOuterLine(field,direction){
  const {selectionStart:at,selectionEnd,value}=field
  if(at!==selectionEnd)return false
  const up=direction<0
  if(up?at===0:at===value.length)return true
  if((up?value.slice(0,at):value.slice(at)).includes('\n'))return false
  const doc=field.ownerDocument
  const style=doc.defaultView.getComputedStyle(field)
  const height=parseFloat(style.lineHeight)
  if(field.scrollHeight<=height*1.5)return true
  const form=doc.createElement('form')
  form.style.cssText='position:fixed;left:0;top:0;visibility:hidden;pointer-events:none'
  const mirror=doc.createElement('textarea')
  mirror.style.cssText='padding:0;border:0;margin:0;overflow:hidden'
  for(const name of ['width','fontFamily','fontSize','fontWeight','fontStyle','lineHeight','letterSpacing',
    'wordSpacing','tabSize','whiteSpace','wordBreak','overflowWrap','lineBreak','textRendering'])mirror.style[name]=style[name]
  mirror.name='cell'
  mirror.wrap='hard'
  mirror.value=value
  form.append(mirror)
  doc.body.append(form)
  try{
    const lines=new FormData(form).get('cell').split(/\r?\n/)
    return up?at<lines[0].length||value[at]==='\n':at>=value.length-lines.at(-1).length
  }finally{form.remove()}
}

export function verticalTableMove(event,row,count,field){
  const {key,metaKey,ctrlKey,shiftKey,altKey}=event
  if(event.defaultPrevented||event.isComposing||event.keyCode===229||shiftKey||altKey)return
  if(metaKey||ctrlKey)return key==='Enter'?{exit:1}:undefined
  const direction=key==='ArrowDown'?1:key==='ArrowUp'?-1:0
  if(!direction||field&&!onOuterLine(field,direction))return
  const target=row+direction
  return target<0||target>=count?{exit:direction}:{row:target}
}
