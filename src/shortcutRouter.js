import {commands,bindings,fromEvent,isRecording} from './shortcuts.js'
import {keyEventOptions} from './shortcutKeys.js'
import {EditorView} from '@codemirror/view'
import {deleteLine,toggleComment} from '@codemirror/commands'

// The first capture listener resolves a binding exactly once. Editors and boards
// still run their own commands, including validation, composition and undo history.
const originalKeys=new Map()
for(const cmd of commands)for(const context of cmd.contexts){
  if(!originalKeys.has(context))originalKeys.set(context,new Map())
  if(cmd.defaultKey)originalKeys.get(context).set(cmd.defaultKey,cmd.id)
}
const old=(context,key)=>originalKeys.get('*').get(key)||originalKeys.get(context)?.get(key)
const input='input,textarea,select,[contenteditable=true]'
const codeKeys={Enter:13,Tab:9,Backspace:8,Delete:46,Space:32,ArrowLeft:37,ArrowRight:39,ArrowUp:38,ArrowDown:40,
  Home:36,End:35,PageUp:33,PageDown:34,BracketLeft:219,BracketRight:221,Slash:191,Backslash:220,Comma:188,Equal:187,Minus:189}
let held
function equivalent(target,combo,repeat=false,type='keydown'){
  const options=keyEventOptions(combo)
  const event=new KeyboardEvent(type,{...options,repeat})
  const number=codeKeys[options.code]||(/^Key|^Digit/.test(options.code)?options.code.slice(-1).charCodeAt(0):0)
  Object.defineProperties(event,{frockCommand:{value:true},keyCode:{value:number},which:{value:number}})
  target.dispatchEvent(event)
}
function scope(el){
  if(el.closest('.ic-board')){
    if(el.matches('textarea')||el.closest('.ic-label'))return 'inlineText'
    return el.matches('input,select')?'field':'inline'
  }
  if(el.closest('dialog,.modal-cover,.context-menu,.tree-popup,.action-menu,.project-bar,.project-history'))return 'field'
  if(el.closest('.ai-float'))return el.matches('.ai-composer textarea')?'chat':'field'
  if(el.closest('.tree-row'))return 'tree'
  if(el.closest('.card-text-editor,.card-text-fallback'))return 'card'
  if(el.closest('.frame-input'))return 'inlineText'
  if(el.closest('.inline-cell-input'))return 'table'
  if(el.closest('.cm-search'))return 'search'
  if(el.closest('.studio-live .cm-content'))return 'live'
  if(el.closest('.moge-layout .cm-content'))return 'classic'
  if(el.closest('.markdown-source'))return 'source'
  if(el.closest('.document-markdown'))return 'rich'
  if(el.closest('.week-task-form'))return 'calendar'
  if(el.matches(input))return 'field'
  const doc=el.closest('.folder-document')||(!el.closest('.stage,.navigator')&&document.querySelector('.folder-document:not(.split-document)'))
  if(doc){
    if(doc.querySelector('.studio-live'))return 'live'
    if(doc.querySelector('.markdown-source'))return 'source'
    if(doc.querySelector('.document-markdown'))return 'rich'
    return doc.dataset.writing==='true'?'classic':'reader'
  }
  return el.closest('.navigator')?'field':'board'
}
function stop(e,prevent=true){
  if(prevent)e.preventDefault()
  e.stopImmediatePropagation()
}
const extras=['callout','versions','table','liveMode','richMode','list','number','quote','task']
const boardExtras=['flow','grid','marquee','frame']
function sendTo(el,name,id){
  el?.dispatchEvent(new CustomEvent(name,{detail:id}))
}
// The pointer may already be stationary when a file opens or changes editor.
// Capture its viewport position once, independent of keyboard focus.
let pointer=null
function trackPointer({clientX,clientY,buttons}){pointer={clientX,clientY,buttons}}
for(const type of ['pointerdown','pointermove','pointerup','mouseover','mousemove','mouseup']){
  window.addEventListener(type,trackPointer,true)
}
function requestMark(kind){
  const event=new CustomEvent('frock-quick-mark',{detail:kind,cancelable:true})
  event.pointer=pointer
  return !document.dispatchEvent(event)
}
function route(e){
  if(document.querySelector('dialog.photo-inbox[open]'))return
  if(e.frockCommand||isRecording()||e.defaultPrevented||e.isComposing||e.keyCode===229)return
  const el=e.target?.closest?e.target:document.activeElement
  if(!el)return
  const combo=fromEvent(e)
  if(!combo)return
  const context=scope(el)
  const current=bindings()
  const applicable=cmd=>cmd.contexts.includes('*')||cmd.contexts.includes(context)
  const command=commands.find(cmd=>current[cmd.id]===combo&&applicable(cmd))
  // Pointer tools can start over a note or canvas before it receives focus.
  // Let the pane under the mouse accept the command and keep unrelated
  // bindings (including a user-customized Quit shortcut) in their own scope.
  const mark=current.question===combo?'question':current.underline===combo?'underline':current.textFrame===combo?'textFrame':null
  if(mark&&(!command||command.id===mark)){
    // Expanded inline canvases live in a dialog. Only their cards, group
    // text, and the canvas surface are drawing areas; keep forms usable.
    const blocked=el.closest('input,select,dialog:not(.ic-window),.modal-cover,.context-menu,.action-menu,.tree-popup,.cm-search,.ai-float')||
      (el.matches('textarea')&&!el.matches('.markdown-source,.ic-card textarea,.frame-input,.card-text-fallback'))||
      document.querySelector('dialog[open]:not(.ic-window),.modal-cover')
    if(mark==='textFrame'){
      const target=pointer?document.elementFromPoint(pointer.clientX,pointer.clientY):el
      if(!(target?.closest('.markdown-workspace')||el.closest('.markdown-workspace'))||
        target?.closest('input,select,textarea:not(.markdown-source),dialog,.cm-panel,.ic-board,.board-surface,.inline-cell-input'))return
    }
    const accepted=!blocked&&!e.repeat&&!pointer?.buttons&&requestMark(mark)
    if(accepted||combo==='Mod-q'||(!blocked&&e.repeat))stop(e)
    return
  }
  if(!command){
    // Unassigned defaults must not reach legacy keymaps (notably delete-line
    // on ⇧⌘K). Keep normal character input and OS text navigation available.
    const prior=old(context,combo)
    const alias=combo.startsWith('Ctrl-')?combo.replace('Ctrl-','Mod-'):
      combo==='Mod-Shift-='?'Mod-=':combo==='Mod-y'?'Mod-Shift-z':
        combo.startsWith('Shift-')&&['board','inline'].includes(context)?combo.slice(6):''
    if(prior){
      stop(e,!['enter','Shift-enter','tab','Shift-tab'].includes(combo))
    }else if(alias){
      const id=old(context,alias)
      if(id&&current[id]!==alias)stop(e)
    }
    return
  }
  const {id,defaultKey}=command
  const host=window.webkit?.messageHandlers?.canvas
  if(command.native&&host&&e.isTrusted){
    stop(e)
    if(!e.repeat)host.postMessage(JSON.stringify({action:'shortcutInvoke',id}))
    return
  }
  if(id==='settings'){
    stop(e)
    if(!e.repeat)window.dispatchEvent(new Event('frock-settings'))
    return
  }
  if(id==='holdPan'){
    if(el.closest('button:focus-visible')&&combo==='space')return
    held={el,code:e.code,key:e.key}
  }
  if(id==='deleteLine'||id==='comment'){
    const cm=el.closest('.cm-editor')
    const view=cm&&EditorView.findFromDOM(cm)
    stop(e)
    if(view&&!view.state.readOnly&&!view.composing)(id==='deleteLine'?deleteLine:toggleComment)(view)
    return
  }
  if(extras.includes(id)){
    stop(e)
    const pane=el.closest('.folder-document')||document.querySelector('.folder-document:not(.split-document)')
    if(!e.repeat)sendTo(pane,'frock-writing-command',id)
    return
  }
  if(boardExtras.includes(id)){
    stop(e)
    if(!e.repeat)sendTo(document.querySelector('.stage'),'frock-board-command',id)
    return
  }
  if(id==='chatBreak'&&combo!==defaultKey){
    stop(e)
    document.execCommand('insertText',false,'\n')
    return
  }
  if(!defaultKey){
    stop(e)
    if(host&&!e.repeat)host.postMessage(JSON.stringify({action:'shortcutInvoke',id}))
    return
  }
  // Preserve trusted events on the normal path (clipboard, native input,
  // conditional commands). Remap only customized keys or localized Option keys.
  if(combo===defaultKey){
    const expected=keyEventOptions(combo).key.toLowerCase()
    // Some input sources report a full-width punctuation or a dead Option character.
    if(e.key.toLowerCase()===expected||e.shiftKey&&!e.altKey)return
  }
  stop(e)
  const target=['board','inline'].includes(context)&&el.matches('button')?
    el.closest('.ic-board')?.querySelector('.ic-stage')||document.querySelector('.stage')||el:el
  equivalent(target,defaultKey,e.repeat)
}
window.addEventListener('keydown',route,true)
window.addEventListener('keyup',e=>{
  if(!held||e.frockCommand||!(held.code?e.code===held.code:e.key===held.key))return
  const target=held.el
  held=null
  if(e.code!=='Space')equivalent(target,'space',false,'keyup')
},true)
window.addEventListener('blur',()=>{held=null;pointer=null})
