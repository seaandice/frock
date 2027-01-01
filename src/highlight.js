import { Decoration, DecorationSet } from '@milkdown/kit/prose/view'
import { Plugin } from '@milkdown/kit/prose/state'
import { $prose } from '@milkdown/kit/utils'

// Decorations keep the Markdown delimiters in the file and in undo history.
export const highlights = $prose(() => new Plugin({
  props: {
    decorations({doc,selection}) {
      const marks = []
      doc.descendants((node,pos,parent) => {
        if (node.type.spec.code) return false
        if (!node.isText || parent.type.spec.code || node.marks.some(m => m.type.spec.code)) return
        for (const m of node.text.matchAll(/(?<!=)==([^=\n]+)==(?!=)/g)) {
          if (!m[1].trim()) continue
          const a = pos + m.index, z = a + m[0].length
          const editing = selection.head >= a && selection.head <= z
          const delim = {class: editing ? 'highlight-marker' : 'highlight-hidden'}
          marks.push(Decoration.inline(a,a+2,delim), Decoration.inline(a+2,z-2,{class:'frock-mark'}), Decoration.inline(z-2,z,delim))
        }
      })
      return DecorationSet.create(doc,marks)
    }
  }
}))
