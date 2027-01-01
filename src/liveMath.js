import {StateEffect,StateField} from '@codemirror/state'
import {syntaxTree} from '@codemirror/language'
import {EditorView,Decoration,WidgetType,showTooltip} from '@codemirror/view'
import {mathSpans} from './mathSyntax.js'
import {renderMath} from './mathRender.js'
import {fenceAt,replace} from './liveCommands.js'
import {t} from './i18n.js'

const focus=StateEffect.define()
class Equation extends WidgetType {
  constructor(span,preview=false){super();this.span=span;this.preview=preview}
  eq(other){
    const a=this.span,b=other.span
    return this.preview===other.preview&&a.from===b.from&&a.to===b.to&&a.open===b.open&&a.value===b.value
  }
  toDOM(view){
    const el=document.createElement(this.span.block&&!this.preview?'div':'span')
    const {value,display,from,to,open}=this.span
    const valid=renderMath(el,value,display)
    el.dataset.mathStart=from
    if(this.preview)el.classList.add('math-preview')
    else{
      el.title=valid?t('点击编辑 LaTeX','Click to edit LaTeX'):t('公式有误，点击修改','Invalid formula. Click to edit.')
      el.onmousedown=event=>{
        if(event.button!==0||view.state.readOnly)return
        event.preventDefault()
        const anchor=Math.min(to-1,from+open.length+view.state.sliceDoc(from+open.length,to).match(/^\s*/)[0].length)
        view.dispatch({selection:{anchor},scrollIntoView:true})
        view.focus()
      }
    }
    return el
  }
  ignoreEvent(event){return event.type!=='copy'}
}

function findEquations(state){
  const tree=syntaxTree(state),doc=state.doc
  const spans=mathSpans(doc.sliceString(0,tree.length),tree,true)
  for(const span of spans){
    const first=doc.lineAt(span.from),end=doc.lineAt(span.to)
    span.block=span.display&&first.from===span.from&&end.to===span.to
  }
  return spans
}

// Keep the actual document as Markdown. Only the focused expression exposes
// its delimiters; a caret just after the closing $ already sees the result.
function paint(state,spans,focused){
  const ranges=[],atomic=[]
  let tooltip=null
  const {main,ranges:selections}=state.selection
  for(const span of spans){
    const {from,to,block,value,display}=span
    const editing=focused&&!state.readOnly&&selections.some(s=>
      s.from>from&&s.from<to||s.to>from&&s.to<to)
    if(!editing){
      const range=Decoration.replace({block,widget:new Equation(span)}).range(from,to)
      ranges.push(range)
      atomic.push(range)
      continue
    }
    ranges.push(Decoration.mark({class:'math-source'}).range(from,to))
    if(block){
      for(let n=state.doc.lineAt(from).number,last=state.doc.lineAt(to).number;n<=last;n++)
        ranges.push(Decoration.line({class:'math-input'}).range(state.doc.line(n).from))
      // Keep the preview inside the editable line. A separate DOM block
      // makes WebKit fold the blank line that follows it into a text edit.
      ranges.push(Decoration.widget({side:1,widget:new Equation(span,true)}).range(to))
    }else if(main.head>from&&main.head<to&&main.empty){
      tooltip={pos:main.head,above:true,create(){
        const dom=document.createElement('div')
        dom.className='math-tip'
        renderMath(dom,value,display)
        return {dom}
      }}
    }
  }
  return {spans,focused,decorations:Decoration.set(ranges,true),atomic:Decoration.set(atomic,true),tooltip}
}
export const liveMath=StateField.define({
  create:state=>paint(state,findEquations(state),false),
  update(prev,tr){
    const changed=tr.docChanged||syntaxTree(tr.startState)!==syntaxTree(tr.state)
    const focused=tr.effects.find(e=>e.is(focus))?.value??prev.focused
    if(!changed&&!tr.selection&&prev.focused===focused&&tr.state.readOnly===tr.startState.readOnly)return prev
    return paint(tr.state,changed?findEquations(tr.state):prev.spans,focused)
  },
  provide:field=>[
    EditorView.focusChangeEffect.of((_,on)=>focus.of(on)),
    EditorView.decorations.from(field,s=>s.decorations),
    EditorView.atomicRanges.of(v=>v.state.field(field).atomic),
    showTooltip.from(field,s=>s.tooltip),
  ],
})

export function insertFormula(view,display){
  const {state}=view,{from,to}=state.selection.main
  if(state.readOnly||view.composing||fenceAt(state,from))return false
  const raw=state.sliceDoc(from,to)
  if(!display&&raw.includes('\n'))return false
  const body=raw||(display?'\\frac{a}{b}':'x^2')
  const before=display?(from===state.doc.lineAt(from).from?'':'\n')+'$$\n':'$'
  const after=display?'\n$$'+(to===state.doc.lineAt(to).to?'':'\n'):'$'
  return replace(view,from,to,before+body+after,from+before.length,from+before.length+body.length)
}

// Source mode unmounts the decoration field but keeps the same commands.
const currentSpans=state=>state.field(liveMath,false)?.spans??findEquations(state)

export function startEquation(view){
  const {state}=view,{doc}=state,{from,empty}=state.selection.main
  if(!empty||state.selection.ranges.length!==1)return false
  const row=doc.lineAt(from)
  const open=state.sliceDoc(row.from,from)
  if(open!=='$$'&&open!=='\\[')return false
  if(fenceAt(state,from)||currentSpans(state).some(s=>s.from<from&&s.to>=from))return false
  const close=open==='$$'?'$$':'\\]'
  const tail=state.sliceDoc(from,row.to)
  const end=tail===close||open==='\\['&&tail===']'?row.to:from
  if(end===row.to&&row.number<doc.lines&&doc.line(row.number+1).text===close)return replace(view,from,end,'\n')
  return replace(view,from,end,'\n\n'+close+(end<row.to?'\n':''),from+1)
}

export function exitEquation(view){
  const {state}=view,{doc}=state,{head}=state.selection.main
  const span=currentSpans(state).find(s=>s.from<head&&s.to>head)
  if(!span)return false
  const {to,block}=span
  if(block&&to===doc.length)return replace(view,to,to,'\n')
  view.dispatch({selection:{anchor:to+Number(block)},scrollIntoView:true})
  return true
}
