// Only these values may cross from an imported document to SVG attributes.
export const isMarkColor=value=>typeof value==='string'&&/^#[a-f\d]{6}$/i.test(value)
const directions=['forward','reverse','both','none']

export function markStyle(item){
  return {
    stroke:isMarkColor(item?.stroke)?item.stroke.toLowerCase():'#3574c5',
    dashed:item?.dashed===true,
    direction:item?.kind==='question'&&directions.includes(item.direction)?item.direction:'forward'
  }
}

// Keep optional defaults out of old files. Return the same reference for a
// no-op so picking an active swatch doesn't add a history entry or save.
export function applyMarkStyle(item,patch){
  if(!item||!patch)return item
  const current=markStyle(item)
  const stroke=isMarkColor(patch.stroke)?patch.stroke.toLowerCase():current.stroke
  const dashed=typeof patch.dashed==='boolean'?patch.dashed:current.dashed
  const direction=item.kind==='question'&&directions.includes(patch.direction)?patch.direction:current.direction
  if(stroke===current.stroke&&dashed===current.dashed&&direction===current.direction)return item
  const next={...item}
  if(stroke!==current.stroke||item.stroke!==undefined)next.stroke=stroke
  if(dashed)next.dashed=true
  else delete next.dashed
  if(direction!=='forward')next.direction=direction
  else delete next.direction
  return next
}
