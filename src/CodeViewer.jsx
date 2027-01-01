import {t as loc,useLanguage} from './i18n.js'
import {trackSurface,remember,recall} from './readingPosition'
import { useCallback, useMemo, useState } from 'react'
import hljs,{languageOf} from './codeLanguages'
import './CodeViewer.css'

const languages=hljs.listLanguages().sort()
const label=id=>hljs.getLanguage(id)?.name || id

export default function CodeViewer({ fileKey, text, name }) {
  useLanguage()
  const auto=languageOf(name) || 'plaintext'
  const [manual,setManual]=useState(()=>recall(fileKey).syntax || '')
  const language=languages.includes(manual)?manual:auto
  const surface=useCallback(el=>trackSurface(el,fileKey,'code'),[fileKey])
  const large=text.length>300000
  const html=useMemo(()=>large?null:hljs.highlight(text,{language}).value,[text,language,large])
  const lines=useMemo(()=>text.split('\n').length,[text])
  const numbers=useMemo(()=>Array.from({length:lines},(_,i)=>i+1).join('\n'),[lines])
  function jump(e){
    e.preventDefault()
    const box=e.currentTarget.closest('.code-viewer').querySelector('.code-scroll')
    const line=Number(e.currentTarget.elements.line.value)
    const height=parseFloat(getComputedStyle(box.querySelector('.code-body')).lineHeight)
    box.scrollTop=14+(line-1)*height
    box.focus({preventScroll:true})
  }
  return <div className="code-viewer">
    <div ref={surface} tabIndex={0} aria-label={name} className="code-scroll">
      <pre className="code-gutter" aria-hidden="true">{numbers}</pre>
      <pre className="code-body">{large?<code className="hljs">{text}</code>:
        <code className={'hljs language-'+language} dangerouslySetInnerHTML={{__html:html}}/>}</pre>
    </div>
    <div className="code-status">
      <select aria-label={loc("语法高亮",'Syntax highlighting')} disabled={large} value={manual} onChange={e=>{
        setManual(e.target.value)
        remember(fileKey,{syntax:e.target.value})
      }}>
        <option value="">{large?loc('大文件 · 纯文本','Large file · Plain text'):loc('自动 · ','Auto · ')+label(auto)}</option>
        {languages.map(id=><option key={id} value={id}>{label(id)}</option>)}
      </select>
      <span>{lines} {loc('行 · 只读',lines===1?'line · Read only':'lines · Read only')}</span>
      <form onSubmit={jump}>
        <input aria-label={loc("跳转行号",'Go to line')} placeholder={loc("行号",'Line number')} name="line" type="number" min="1" max={lines} required/>
        <button type="submit">{loc('跳转','Go')}</button>
      </form>
    </div>
  </div>
}
