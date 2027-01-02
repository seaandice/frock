import {createRoot} from 'react-dom/client'
import {StateEffect,Transaction} from '@codemirror/state'
import {Decoration,WidgetType} from '@codemirror/view'
import {codePanel,isCodeFolded,setCodeFolded} from './codeFolds'
import CodeFoldButton from './CodeFoldButton'

export const refreshCodeFolds=StateEffect.define()

class CodeControl extends WidgetType {
  constructor(panel,folded,fileKey){
    super()
    this.panel=panel
    this.folded=folded
    this.fileKey=fileKey
  }
  eq(other){
    const a=this.panel,b=other.panel
    return other.fileKey===this.fileKey&&other.folded===this.folded&&a.key===b.key&&a.from===b.from&&a.to===b.to&&a.lines===b.lines&&a.language===b.language
  }
  get estimatedHeight(){return this.folded?36:-1}
  toDOM(view){
    const el=document.createElement(this.folded?'div':'span')
    el.className=this.folded?'live-widget live-code-folded':'live-code-control'
    el.contentEditable='false'
    el.reactRoot=createRoot(el)
    this.updateDOM(el,view)
    return el
  }
  updateDOM(el,view){
    if(!el.reactRoot||this.folded!==el.classList.contains('live-code-folded'))return false
    const {key,from,to,language,lines}=this.panel
    el.dataset.start=from
    el.dataset.end=to
    el.panel=this.panel
    const toggle=()=>{
      if(!el.isConnected||el.panel!==this.panel||view.composing)return
      const {selection}=view.state
      const inside=selection.ranges.some(r=>r.from<=to&&r.to>=from)
      // Don't leave an editable caret inside invisible code. Preserve the
      // selection in other paragraphs and keep folding out of the undo stack.
      const move=!this.folded&&inside
      if(move&&view.hasFocus)view.contentDOM.blur()
      setCodeFolded(this.fileKey,key,!this.folded)
      view.dispatch({
        effects:refreshCodeFolds.of(null),annotations:Transaction.addToHistory.of(false),
        selection:move?{anchor:from}:undefined
      })
    }
    el.reactRoot.render(<CodeFoldButton folded={this.folded} language={language} lines={lines} onToggle={toggle}/>)
    return true
  }
  ignoreEvent(){return true}
  destroy(el){queueMicrotask(()=>el.reactRoot.unmount())}
}

export function addCodeControl(state,node,fileKey,seen,blocks,extras){
  const panel=codePanel(state,node,seen)
  if(!panel)return
  // Always supply the small button. The block replacement covers it until
  // expanded or temporarily exposed by a search selection inside the block.
  extras.push(Decoration.widget({widget:new CodeControl(panel,false,fileKey),side:1}).range(panel.header))
  if(isCodeFolded(fileKey,panel.key)){
    const widget=new CodeControl(panel,true,fileKey)
    blocks.push(Decoration.replace({block:true,widget}).range(panel.from,panel.to))
  }
}
