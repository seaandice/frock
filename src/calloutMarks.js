import {EditorView,Decoration,WidgetType} from '@codemirror/view'
import {StateEffect,StateField} from '@codemirror/state'
import {calloutItems} from './calloutState.js'
import {isPointMark} from './calloutData.js'
import {calloutArrows} from './calloutArrows.js'
import {t,subscribeLanguage} from './i18n.js'

export const showPending=StateEffect.define()
const pending=StateField.define({
  create:()=>null,
  update(value,tr){
    if(tr.docChanged||tr.effects.some(e=>e.is(showPending)))return tr.effects.find(e=>e.is(showPending))?.value??null
    return value
  }
})

// Both a dark custom fill on light paper and the reverse must remain legible.
export function calloutInk(fill){
  const [r,g,b]=[1,3,5].map(i=>{
    const x=Number.parseInt(fill.slice(i,i+2),16)/255
    return x<=.04045?x/12.92:((x+.055)/1.055)**2.4
  })
  return .2126*r+.7152*g+.0722*b>.179?'#111820':'#fff'
}
function colors({stroke,fill}){
  const ink=calloutInk(fill)
  return '--co-stroke:'+stroke+';--co-fill:'+fill+';--co-ink:'+ink
}

class Note extends WidgetType {
  constructor(item,open,readOnly){
    super()
    Object.assign(this,{item,open,readOnly})
  }
  eq(other){
    const a=this.item,b=other.item
    return a.id===b.id&&a.text===b.text&&a.align===b.align&&a.stroke===b.stroke&&a.fill===b.fill&&this.readOnly===other.readOnly
  }
  get estimatedHeight(){return 88}
  toDOM(view){
    const {item}=this
    const row=document.createElement('div')
    row.className='frock-note-row'
    row.dataset.align=item.align
    row.contentEditable='false'
    const note=document.createElement('button')
    note.className='frock-note frock-target'
    note.type='button'
    note.disabled=this.readOnly
    note.setAttribute('style',colors(item))
    note.dataset.callout=item.id
    const text=document.createElement('span')
    text.textContent=item.text
    note.append(text)
    const label=()=>{note.title=t('编辑批注连线','Edit callout')}
    label()
    row.release=subscribeLanguage(label)
    note.onmousedown=e=>e.preventDefault()
    note.onclick=e=>{e.stopPropagation();this.open(item.id)}
    row.append(note)
    row.observe=new ResizeObserver(()=>view.requestMeasure())
    row.observe.observe(row)
    return row
  }
  destroy(row){row.release?.();row.observe?.disconnect()}
  ignoreEvent(){return true}
}

function highlight(item,target,isPending){
  if(item.kind==='underline')return Decoration.mark({
    class:'frock-callout-mark frock-underline',
    attributes:{'data-callout':item.id,style:'--co-stroke:'+item.stroke,
      title:t('双击修改下划线颜色或删除','Double-click to recolor or remove this underline')}
  })
  const cls=target?'target':'source frock-'+item.kind
  return Decoration.mark({class:'frock-callout-mark frock-'+cls+(isPending?' frock-pending':''),
    attributes:{'data-callout':item.id,style:colors(item),title:item.target?
      t('双击编辑 · ⌘ 单击跳到另一端','Double-click to edit · ⌘-click to jump to the other end'):
      t('双击编辑批注连线','Double-click to edit this callout')}})
}

// Keep the row out of the editable text and reserve its height before CodeMirror
// computes its viewport. Changing the font or page width then reflows the note.
export function calloutLayer(open){
  return [pending,calloutArrows,
    EditorView.decorations.compute([calloutItems,pending,'doc',EditorView.editable],state=>{
      const ranges=[]
      const draft=state.field(pending)
      const mark=item=>{
        if(isPointMark(item)||item.orphan||item.to>state.doc.length||item.from>=item.to)return
        ranges.push(highlight(item,false,item===draft).range(item.from,item.to))
        if(item===draft||item.kind==='underline')return
        if(item.target){
          const {from,to}=item.target
          if(to<=state.doc.length&&from<to)ranges.push(highlight(item,true,false).range(from,to))
        }else{
          const at=state.doc.lineAt(item.to).to
          ranges.push(Decoration.widget({block:true,side:1,widget:new Note(item,open,state.readOnly)}).range(at))
        }
      }
      for(const item of state.field(calloutItems))if(item.id!==draft?.id)mark(item)
      if(draft)mark(draft)
      return Decoration.set(ranges,true)
    }),
    EditorView.domEventHandlers({
      mousedown(event,view){
        const el=event.target.closest('.frock-callout-mark')
        if(!el||!(event.metaKey||event.ctrlKey)||event.button!==0||view.state.field(pending))return false
        const item=view.state.field(calloutItems).find(i=>i.id===el.dataset.callout)
        if(!item?.target)return false
        const {from,to}=el.classList.contains('frock-target')?item:item.target
        event.preventDefault()
        view.dispatch({selection:{anchor:from,head:to},effects:EditorView.scrollIntoView(from,{y:'center'})})
        view.focus()
        return true
      },
      dblclick(event,view){
        const el=event.target.closest('.frock-callout-mark')
        if(!el||view.state.readOnly||view.state.field(pending))return false
        event.preventDefault()
        open(el.dataset.callout)
        return true
      }
    })
  ]
}

