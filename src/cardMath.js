import {parserCtx,remarkStringifyOptionsCtx} from '@milkdown/kit/core'
import {Slice} from '@milkdown/kit/prose/model'
import {Plugin,TextSelection} from '@milkdown/kit/prose/state'
import {closeHistory} from '@milkdown/kit/prose/history'
import {$node,$prose,$remark,$view} from '@milkdown/kit/utils'
import {mathSpans,parseFormulaTree} from './mathSyntax.js'
import {renderMath} from './mathRender.js'
import {t} from './i18n.js'

export function cardMathTree(parse,source) {
  return parseFormulaTree(parse,source,({from,to})=>({type:'cardFormula',value:source.slice(from,to)}))
}

// Text such as \$x\$ is decoded into plain $x$ by CommonMark. Escape
// delimiters only if this text node would become math on the next open.
export function preserveLiteralMath(value) {
  if(!value.includes('$'))return value
  let result='',offset=0
  for(const {from,to,open} of mathSpans(value)){
    if(!open.startsWith('$'))continue
    const mark='\\$'.repeat(open.length)
    result+=value.slice(offset,from)+mark+value.slice(from+open.length,to-open.length)+mark
    offset=to
  }
  return result+value.slice(offset)
}

export function configureCardMath(ctx) {
  ctx.update(remarkStringifyOptionsCtx,options=>{
    const text=options.handlers.text
    return {...options,handlers:{
      ...options.handlers,
      cardFormula(node,parent,state,info) {
        // Keep multiline closing markers on their own line when a user
        // resumes writing immediately after the display.
        const raw=node.value
        return raw.includes('\n')&&info.after&&!/^\s/.test(info.after)?raw+'\n':raw
      },
      text(node,parent,state,info) {
        const value=preserveLiteralMath(text(node,parent,state,info))
        if(!/^\d/.test(value))return value
        const siblings=parent.children
        const before=siblings[siblings.indexOf(node)-1]
        // The currency guard must not turn an existing formula into plain
        // prose when the next character happens to be a digit.
        return before?.type==='cardFormula'&&split(before.value).open==='$'?
          '&#'+value.charCodeAt(0)+';'+value.slice(1):value
      },
    }}
  })
}

const parseMath=$remark('cardFormulaParser',()=>function(){
  const parse=this.parser
  this.parser=(source,file)=>cardMathTree(text=>parse(text,file),source)
})

const delimiters={'$':'$','$$':'$$','\\(':'\\)','\\[':'\\]'}
function split(raw) {
  const start=raw.startsWith('$')&&(!raw.startsWith('$$')||raw==='$$')?'$':raw.slice(0,2)
  const end=delimiters[start]
  const display=start==='$$'||start==='\\['
  const inner=raw.slice(start.length,-end.length)
  const padded=display&&inner.startsWith('\n')&&inner.endsWith('\n')&&inner.length>=2
  return {display,open:padded?start+'\n':start,close:padded?'\n'+end:end,
    value:padded?inner.slice(1,-1):inner}
}

// Store the entire original token, not rendered HTML. Clipboard text, undo
// and project autosave all read the same value, including the delimiters.
const formula=$node('card_formula',()=>({
  inline:true,group:'inline',atom:true,
  attrs:{raw:{validate:'string'}},
  leafText:node=>node.attrs.raw,
  toDOM:node=>['span',{'data-card-formula':node.attrs.raw},node.attrs.raw],
  parseDOM:[{tag:'span[data-card-formula]',getAttrs:el=>{
    const raw=el.dataset.cardFormula
    const span=mathSpans(raw)[0]
    return span?.from===0&&span.to===raw.length?{raw}:false
  }}],
  parseMarkdown:{
    match:node=>node.type==='cardFormula',
    runner:(state,node,type)=>state.addNode(type,{raw:node.value}),
  },
  toMarkdown:{
    match:node=>node.type.name==='card_formula',
    // The raw Markdown handler bypasses escaping. No user HTML is mounted.
    runner:(state,node)=>state.addNode('cardFormula',undefined,node.attrs.raw),
  },
}))

function formulaView(node,view,getPos) {
  const dom=document.createElement('span')
  const preview=document.createElement('span')
  dom.className='card-formula'
  dom.contentEditable='false'
  dom.append(preview)
  let source
  function draw() {
    const {display,value}=split(node.attrs.raw)
    dom.classList.toggle('card-display',display)
    renderMath(preview,value.trim(),display)
    preview.title=t('点击编辑公式','Click to edit formula')
    if(source){
      if(source.value!==value)source.value=value
      source.rows=Math.min(8,Math.max(1,value.split('\n').length))
    }
  }
  function finish() {
    const pos=getPos()
    if(pos==null)return
    const {state}=view
    const empty=!source.value.trim()
    const tr=empty?state.tr.delete(pos,pos+1):state.tr
    tr.setSelection(TextSelection.create(tr.doc,pos+Number(!empty)))
    view.dispatch(closeHistory(tr))
    view.focus()
  }
  preview.onmousedown=e=>e.preventDefault()
  preview.onclick=e=>{
    if(!view.editable)return
    e.stopPropagation()
    if(source){source.focus();return}
    source=document.createElement('textarea')
    source.className='card-math-source'
    source.spellcheck=false
    source.placeholder=t('输入 LaTeX 公式','Type a LaTeX formula')
    source.setAttribute('aria-label',t('编辑 LaTeX 公式','Edit LaTeX formula'))
    dom.append(source)
    draw()
    source.oninput=()=>{
      const pos=getPos()
      if(pos==null||!view.editable)return
      const {open,close}=split(node.attrs.raw)
      const raw=open+source.value+close
      if(raw!==node.attrs.raw)view.dispatch(view.state.tr.setNodeMarkup(pos,null,{raw}))
    }
    source.onkeydown=event=>{
      event.stopPropagation()
      if(event.isComposing)return
      if(event.key==='Escape'||event.key==='Enter'&&(event.metaKey||event.ctrlKey||!split(node.attrs.raw).display)){
        event.preventDefault()
        finish()
      }
    }
    source.onblur=()=>{
      const empty=!source.value.trim()
      source.remove()
      source=null
      if(empty)queueMicrotask(()=>{
        const pos=getPos()
        if(pos!=null&&dom.isConnected&&!source&&view.state.doc.nodeAt(pos)===node)
          view.dispatch(view.state.tr.delete(pos,pos+1))
      })
    }
    source.focus()
  }
  draw()
  return {
    dom,stopEvent:()=>true,ignoreMutation:()=>true,
    update(next){
      if(next.type!==node.type)return false
      node=next
      draw()
      return true
    },
  }
}

function inCode(state) {
  return state.selection.$from.parent.type.spec.code||
    (state.storedMarks||state.selection.$from.marks()).some(mark=>mark.type.spec.code)
}

export function startCardFormula(view,event) {
  if(!view.editable||event.key!=='Enter'||event.shiftKey||event.ctrlKey||event.metaKey||inCode(view.state))return false
  const {state}=view,{$from,empty}=state.selection
  if(state.selection.node?.type.name==='card_formula'){
    view.nodeDOM($from.pos)?.firstElementChild?.click()
    return true
  }
  if(!empty||!$from.parent.inlineContent)return false
  const left=$from.parent.textBetween(0,$from.parentOffset,'','\ufffc').split('\n').at(-1)
  const marker=left.trim()
  if(marker!=='$$'&&marker!=='\\[')return false
  const pos=$from.pos-left.length
  const raw=marker+'\n\n'+delimiters[marker]
  const atom=state.schema.nodes.card_formula.create({raw})
  view.dispatch(closeHistory(state.tr).replaceWith(pos,$from.pos,atom))
  view.nodeDOM(pos)?.firstElementChild?.click()
  return true
}

export function convertCardFormulas(transactions,previous,state) {
  if(!transactions.some(tr=>tr.docChanged))return null
  const start=previous.doc.content.findDiffStart(state.doc.content)
  if(start==null)return null
  const end=previous.doc.content.findDiffEnd(state.doc.content).b
  if(end<=start)return null
  const changes=[]
  state.doc.nodesBetween(start,end,(node,pos)=>{
    if(node.type.spec.code)return false
    if(node.marks.some(mark=>mark.type.spec.code)){
      // A code mark serializes node.text. Materialize a selected formula
      // as literal text so toggling inline code never discards the source.
      if(node.type.name==='card_formula')changes.push({from:pos,to:pos+1,atom:state.schema.text(node.attrs.raw,node.marks)})
      return false
    }
    if(!node.isText)return
    for(const {from,to} of mathSpans(node.text)){
      if(pos+from>=end||pos+to<=start)continue
      if(node.text.slice(0,from).match(/(?<!\\)`+/g)?.length%2===1)continue
      const atom=state.schema.nodes.card_formula.create({raw:node.text.slice(from,to)},null,node.marks)
      changes.push({from:pos+from,to:pos+to,atom})
    }
  })
  if(!changes.length)return null
  const tr=state.tr
  for(const {from,to,atom} of changes.reverse())tr.replaceWith(from,to,atom)
  return tr
}

const input=$prose(ctx=>new Plugin({
  appendTransaction:convertCardFormulas,
  props:{
    handlePaste(view,event) {
      if(!view.editable||inCode(view.state))return false
      const text=event.clipboardData?.getData('text/plain')
      if(!text||!mathSpans(text).length)return false
      const doc=ctx.get(parserCtx)(text)
      if(!doc?.content.size)return false
      view.dispatch(view.state.tr.replaceSelection(Slice.maxOpen(doc.content)).scrollIntoView())
      return true
    },
  },
}))

export const cardMath=[...parseMath,formula,$view(formula,()=>formulaView),input]

