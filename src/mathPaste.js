import {Fragment} from '@milkdown/kit/prose/model'
import {TextSelection} from '@milkdown/kit/prose/state'
import {closeHistory} from '@milkdown/kit/prose/history'
import {mathSpans} from './mathSyntax.js'

// Accept only a complete formula. Mixed Markdown must retain its surrounding
// text, images and formatting through the normal clipboard handler.
function pastedFormula(input) {
  const s = input.trim()
  if (!s || s.length > 32768) return
  const [span] = mathSpans(s)
  if (span?.from === 0 && span.to === s.length) return span
  const clean = s.replace(/[\u200b\u200c\ufeff]/g,'').replace(/\\_/g,'_')
  const repeated = /^([a-zA-Z0-9]+)([a-zA-Z][_^](?:[a-zA-Z0-9]|\{[a-zA-Z0-9_^{}]+\}))\1$/.exec(clean)
  if (repeated && repeated[2].replace(/[_^{}]/g,'') === repeated[1]) return {value:repeated[2]}
  if (/^π\\piπ$/.test(clean)) return {value:'\\pi'}
}

export function pastedMath(input) {
  return pastedFormula(input)?.value
}

export function pasteFormula(view,event) {
  const {state} = view
  const {$from,$to} = state.selection
  if (view.editable===false || !$from.sameParent($to) || !$from.parent.inlineContent ||
      $from.parent.type.spec.code || (state.storedMarks||$from.marks()).some(mark=>mark.type.spec.code)) return false
  const data = event.clipboardData
  const formula = data && pastedFormula(data.getData('text/plain'))
  if (!formula) return false
  const {value,display} = formula
  if (!display) {
    const math = state.schema.nodes.math_inline
    if (!math) return false
    view.dispatch(state.tr.replaceSelectionWith(math.create({value})).scrollIntoView())
    return true
  }

  // Crepe maps LaTeX code blocks to display math on serialization. Only
  // replace the selected range, keeping marks and images on both sides.
  const code = state.schema.nodes.code_block
  if (!code || !$from.depth) return false
  const before = $from.parent.cut(0,$from.parentOffset)
  const after = $to.parent.cut($to.parentOffset)
  const expression = code.create({language:'LaTeX'},state.schema.text(value))
  const replacement = Fragment.fromArray([
    ...(before.content.size?[before]:[]),expression,...(after.content.size?[after]:[]),
  ])
  const index = $from.index(-1)
  if (!$from.node(-1).canReplace(index,index+1,replacement)) return false
  const start = $from.before()
  const tr = closeHistory(state.tr).replaceWith(start,$from.after(),replacement)
  const end = start + replacement.size - (after.content.size?after.nodeSize:0)
  view.dispatch(tr.setSelection(TextSelection.near(tr.doc.resolve(end))).scrollIntoView())
  return true
}
