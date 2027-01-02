import {t as loc,useLanguage} from './i18n.js'
import Icon from './Icons'
import './CodeFoldButton.css'

export default function CodeFoldButton({folded,language,lines,onToggle}){
  useLanguage()
  const action=folded?loc('展开代码','Expand code'):loc('收起代码','Collapse code')
  const name=language?.trim().split(/\s+/,1)[0]||loc('纯文本','Plain text')
  return <button type="button" className="code-disclosure" aria-expanded={!folded}
    aria-label={action} title={action}
    onMouseDown={event=>{event.preventDefault();event.stopPropagation()}}
    onClick={event=>{event.stopPropagation();onToggle()}}>
    {folded&&<>
      <Icon name="codeBlock" size={15}/>
      <span className="code-disclosure-language">{name}</span>
      <span className="code-disclosure-lines">{lines} {loc('行',lines===1?'line':'lines')}</span>
    </>}
    <span className="code-disclosure-action">{action}</span>
    <Icon name={folded?'chevronRight':'chevronDown'} size={14}/>
  </button>
}
