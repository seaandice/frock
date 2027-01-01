import { blockBounds, cardBlocks, resizeBlockBounds } from './canvas.js'

function alignBlock(drag) {
  const {node, block, resize} = drag
  const initial = blockBounds(node,block)
  const siblings = cardBlocks(node).filter(b => b.id !== block.id).map(b => blockBounds(node,b))
  const result = {...drag, guides:[]}
  for (const [i,axis,size] of [[0,'x','width'],[1,'y','height']]) {
    const sign = resize?.[i]
    if (resize && !sign) continue
    let best
    function consider(side,line) {
      const offset = line - initial[axis] - side * initial[size]
      const distance = Math.abs(offset - drag[axis])
      if (distance * drag.view.k > 5 || (best && distance >= best.distance)) return
      // Reject candidates blocked by the card inset or minimum block size.
      const bounds = resize
        ? resizeBlockBounds(node,initial,resize,i ? 0 : offset,i ? offset : 0)
        : blockBounds(node,{...initial,[axis]:initial[axis]+offset})
      if (Math.abs(bounds[axis]+side*bounds[size]-line) > 1e-6) return
      best = {distance,offset,line}
    }
    for (const other of siblings) {
      for (const side of resize ? [sign > 0 ? 1 : 0] : [0,1]) {
        consider(side,other[axis])
        consider(side,other[axis]+other[size])
      }
      if (!resize) consider(0.5,other[axis]+other[size]/2)
    }
    if (!resize) consider(0.5,node[size]/2)
    if (best) {
      result[axis] = best.offset
      result.guides.push({axis,line:node[axis]+best.line})
    }
  }
  return result
}

export function align(drag, nodes, bypass) {
  if (bypass) return drag
  if (drag.kind === 'block') return alignBlock(drag)
  if (!['move','resize'].includes(drag.kind)) return drag
  const excluded = new Set([drag.node.id, ...(drag.groupChildren || []).map(n => n.id)])
  const guides = []
  for (const [i,axis,size] of [[0,'x','width'],[1,'y','height']]) {
    const sign = drag.resize?.[i]
    if (drag.kind === 'resize' && !sign) continue
    const edges = drag.kind === 'move' ? [0,1] : [sign > 0 ? 1 : 0]
    let limit = 5 / drag.view.k
    let best
    for (const target of nodes) {
      if (excluded.has(target.id)) continue
      for (const side of edges) {
        const at = drag.node[axis] + side * drag.node[size] + drag[axis]
        for (const line of [target[axis], target[axis]+target[size]]) {
          const delta = line - at
          if (Math.abs(delta) > limit) continue
          if (sign && drag.node[size] + sign*(drag[axis]+delta) < Math.min(drag.node[size],i ? 80 : 120)) continue
          limit = Math.abs(delta)
          best = {axis,line,delta}
        }
      }
    }
    if (best) {
      drag[axis] += best.delta
      guides.push(best)
    }
  }
  return {...drag,guides}
}
