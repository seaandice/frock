import { InputRule } from '@milkdown/kit/prose/inputrules'
import { Fragment } from '@milkdown/kit/prose/model'
import { TextSelection } from '@milkdown/kit/prose/state'
import { closeHistory } from '@milkdown/kit/prose/history'

// Milkdown's default rule retypes the entire paragraph as code. Replace only
// the trigger and keep the remainder in a paragraph with its original marks.
export function richFenceRule() {
  return new InputRule(/^ {0,3}(?:`{3,}|~{3,}|···|｀｀｀)([\w+#.-]*)\s$/, (state, match, from, to) => {
    const start = state.doc.resolve(from), end = state.doc.resolve(to)
    if (!start.sameParent(end) || start.parentOffset !== 0 || !start.parent.isTextblock || start.parent.type.spec.code) return null
    const block = state.schema.nodes.code_block.create({ language: match[1] })
    const nodes = [block]
    if (end.parentOffset < end.parent.content.size) nodes.push(end.parent.cut(end.parentOffset))
    const replacement = Fragment.fromArray(nodes)
    const index = start.index(-1)
    if (!start.node(-1).canReplace(index, index + 1, replacement)) return null
    const pos = start.before()
    const tr = closeHistory(state.tr).replaceWith(pos, start.after(), replacement)
    return tr.setSelection(TextSelection.create(tr.doc, pos + 1)).scrollIntoView()
  })
}
