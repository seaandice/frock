// Only a shallower heading can be a parent. Missing levels do not add empty nodes.
export function outlineTree(entries,query=''){
  const term=query.trim().toLocaleLowerCase()
  const roots=[],stack=[],all=[]
  for(const entry of entries){
    while(stack.length&&stack.at(-1).level>=entry.level)stack.pop()
    const parent=stack.at(-1)
    const item={...entry,children:[],depth:stack.length,parentKey:parent?.key,
      match:!term||entry.label.toLocaleLowerCase().includes(term)}
    all.push(item)
    if(parent)parent.children.push(item)
    else roots.push(item)
    stack.push(item)
  }
  const filter=items=>items.filter(item=>{
    item.children=filter(item.children)
    return item.match||item.children.length
  })
  return {roots:term?filter(roots):roots,all,parents:all.filter(n=>n.children.length).map(n=>n.key)}
}

export function currentSection(tops,threshold){
  let low=0,high=tops.length
  while(low<high){
    const mid=(low+high)>>1
    if(tops[mid]<=threshold)low=mid+1
    else high=mid
  }
  return tops.length?Math.max(0,low-1):-1
}

export function moveAmong(event,container,selector){
  const rows=Array.from(container.querySelectorAll(selector)).filter(el=>!el.disabled&&el.getClientRects().length)
  const index=rows.indexOf(event.currentTarget)
  const pos={ArrowUp:index-1,ArrowDown:index+1,Home:0,End:rows.length-1}[event.key]
  if(pos===undefined||!rows.length||event.isComposing||event.altKey||event.metaKey||event.ctrlKey)return false
  event.preventDefault()
  event.stopPropagation()
  rows[Math.max(0,Math.min(rows.length-1,pos))].focus()
  return true
}
