import {t as loc,useLanguage} from './i18n.js'
import {hint as shortcutHint,titleWithKey} from './shortcuts'
import {classHighlighter} from '@lezer/highlight'
import {useLayoutEffect,useRef} from 'react'
import {Compartment,EditorState,Transaction} from '@codemirror/state'
import {EditorView,keymap,drawSelection,highlightActiveLine,placeholder} from '@codemirror/view'
import {defaultKeymap,history,historyKeymap,indentWithTab,selectAll} from '@codemirror/commands'
import {LanguageDescription,syntaxHighlighting,bracketMatching,indentUnit} from '@codemirror/language'
import {languages} from '@codemirror/language-data'
import {languageOf} from './codeLanguages'
import {bindRegion} from './regionSelect'
import './FencedEditor.css'

function languageFor(info){
  const hint=info.trim().split(/\s+/)[0].toLowerCase()
  if(!hint)return null
  const mapped=languageOf('code.'+hint)
  return LanguageDescription.matchLanguageName(languages,hint,false)
    || LanguageDescription.matchLanguageName(languages,mapped==='cuda'?'cpp':mapped||hint,false)
}

const localizedUI=new Compartment()
function codeLabels(){
  return [
    EditorView.contentAttributes.of({'aria-label':loc('代码内容','Code'),spellcheck:'false',autocorrect:'off',autocapitalize:'off'}),
    placeholder(loc('在此输入或粘贴代码','Type or paste code here')),
  ]
}

export default function FencedEditor({body,info,readOnly,autoFocus,onChange,onExit}){
  const locale=useLanguage()
  const host=useRef(null),viewRef=useRef(null),callbacks=useRef(null),languageRef=useRef(null)
  const description=languageFor(info)
  useLayoutEffect(()=>{callbacks.current={body,onChange,onExit}})
  useLayoutEffect(()=>{
    const language=new Compartment()
    languageRef.current=language
    const exit=()=>{if(!readOnly)callbacks.current.onExit();return true}
    const view=new EditorView({
      parent:host.current,
      doc:callbacks.current.body,
      extensions:[
        EditorState.readOnly.of(readOnly),EditorView.editable.of(!readOnly),
        localizedUI.of(codeLabels()),
        EditorState.tabSize.of(4),indentUnit.of('    '),history(),drawSelection(),
        bracketMatching(),highlightActiveLine(),syntaxHighlighting(classHighlighter),
        language.of([]),
        EditorView.domEventHandlers({
          beforeinput(event,v){
            // WebKit can leave an extra line when replacing multiple highlighted DOM lines.
            if(readOnly||event.isComposing||v.composing||!event.cancelable||
              event.inputType!=='insertText'||event.data==null)return false
            const {from,to}=v.state.selection.main
            if(from!==0||to!==v.state.doc.length||v.state.doc.lines<2)return false
            v.dispatch(v.state.replaceSelection(event.data),{userEvent:'input.type',scrollIntoView:true})
            return true
          }
        }),
        keymap.of([
          {key:'Mod-Enter',run:exit},
          {key:'Ctrl-Enter',run:exit},
          {key:'ArrowDown',run:v=>{
            const sel=v.state.selection.main
            return sel.empty&&sel.head===v.state.doc.length&&exit()
          }},
          {key:'Escape',run:v=>{v.contentDOM.blur();return true}},
          indentWithTab,...historyKeymap,...defaultKeymap
        ]),
        EditorView.updateListener.of(u=>{
          if(u.docChanged&&u.state.doc.toString()!==callbacks.current.body)
            callbacks.current.onChange(u.state.doc.toString())
        }),
      ],
    })
    viewRef.current=view
    const unbind=bindRegion(view.contentDOM,()=>selectAll(view))
    return ()=>{unbind();viewRef.current=null;view.destroy()}
  },[readOnly])
  useLayoutEffect(()=>{
    viewRef.current.dispatch({effects:localizedUI.reconfigure(codeLabels())})
  },[locale])
  useLayoutEffect(()=>{
    const view=viewRef.current,language=languageRef.current
    let alive=true
    view.dispatch({effects:language.reconfigure([])})
    description?.load().then(support=>{
      if(alive)view.dispatch({effects:language.reconfigure(support)})
    }).catch(()=>{/* Preserve editing when the optional syntax module is unavailable. */})
    return ()=>{alive=false}
  },[description,readOnly])
  useLayoutEffect(()=>{
    const v=viewRef.current
    if(v&&v.state.doc.toString()!==body)v.dispatch({
      changes:{from:0,to:v.state.doc.length,insert:body},annotations:Transaction.addToHistory.of(false)
    })
  },[body])
  useLayoutEffect(()=>{
    if(autoFocus){
      viewRef.current.focus()
      host.current.scrollIntoView({block:'nearest'})
    }
  },[autoFocus])
  return <section className="fenced-editor">
    <div className="code-controls" onMouseDown={e=>{if(e.target.closest('button'))e.preventDefault()}}>
      <input aria-label={loc("代码语言",'Code language')} title={loc("输入代码语言，例如 python、c、cpp",'Enter a language such as python, c or cpp')} placeholder={loc("纯文本",'Plain text')}
        value={info} disabled={readOnly} spellCheck={false} autoCapitalize="off" autoCorrect="off"
        onChange={e=>{if(!/^[~]|[`\r\n]/.test(e.target.value))onChange(body,e.target.value)}}
        onKeyDown={e=>{
          if(!e.nativeEvent.isComposing&&['Enter','Escape'].includes(e.key)){
            e.preventDefault()
            viewRef.current.focus()
          }
        }}/>
      <button type="button" onClick={()=>{const v=viewRef.current;v.focus();selectAll(v)}}>{loc('全选代码','Select all code')}</button>
      <button type="button" disabled={readOnly} onClick={onExit} title={titleWithKey(loc('在下方写正文','Write below'),'exitCode')}>{loc('在下方写正文','Write below')} {shortcutHint('exitCode')}</button>
    </div>
    <div ref={host}/>
  </section>
}
