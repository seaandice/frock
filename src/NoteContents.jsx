import {t as loc,useLanguage} from './i18n.js'
import {selectRegion} from './regionSelect'
import NoteImage from './NoteImage'
import CodeFoldButton from './CodeFoldButton'
import MermaidDiagram from './MermaidDiagram'
import {isMermaid} from './mermaidSource'
import {memo,useState} from 'react'
import ReactMarkdown from 'react-markdown'
import gfm from 'remark-gfm'
import {remarkFormulas} from './remarkFormulas'
import {FormulaNode} from './Formula'
import hljs,{languageOf} from './codeLanguages'
import './NoteContents.css'

export function SourceButton({onClick}){
  useLanguage()
  return <button type="button" title={loc('编辑这部分的 Markdown 源码','Edit Markdown source for this block')} className="live-source" onClick={onClick}>{loc('源码','Source')}</button>
}

function CodeBlock({node,children}){
  useLanguage()
  const [folded,fold]=useState(false)
  const code=node.children[0]
  const tags=code?.properties?.className||[]
  const raw=code?.children?.[0]?.value??(code?.tagName==='code'?'':null)
  if(typeof raw!=='string')return <pre>{children}</pre>
  const hint=tags.find(v=>v.startsWith('language-'))?.slice(9).toLowerCase()||''
  const language=hljs.getLanguage(hint)?hint:languageOf('snippet.'+hint)
  const syntax=language&&hljs.getLanguage(language)
  const text=raw.replace(/\n$/,'')
  const highlighted=!folded&&syntax&&text.length<=100000?hljs.highlight(text,{language,ignoreIllegals:true}).value:null
  const label=syntax?.name||hint||loc('纯文本','Plain text')
  return <><div className="note-code" data-label={label}>
    <div className="note-code-tools" data-folded={folded}>
      {!folded&&<span>{label}</span>}
      {!folded&&<button type="button" className="select-code" onMouseDown={e=>e.preventDefault()}
        onClick={e=>{e.stopPropagation();selectRegion(e.currentTarget.closest('.note-code').querySelector('pre'))}}>{loc('全选代码','Select all code')}</button>}
      <CodeFoldButton folded={folded} language={label} lines={text?text.split('\n').length:0} onToggle={()=>fold(!folded)}/>
    </div>
    {!folded&&<pre tabIndex={0}>{highlighted?<code className="hljs" dangerouslySetInnerHTML={{__html:highlighted}}/>:<code>{text}</code>}</pre>}
  </div>{isMermaid(hint)&&<MermaidDiagram source={text}/>}</>
}

function NoteTable({children}){
  useLanguage()
  return <div className="note-grid" tabIndex={0}><button className="select-grid" onClick={e=>{e.stopPropagation();selectRegion(e.currentTarget.nextElementSibling)}}>{loc('全选表格','Select table')}</button><table tabIndex={-1}>{children}</table></div>
}

function highlight(){
  return tree=>{
    function walk(node){
      if(!node.children||node.type==='code')return
      node.children=node.children.flatMap(child=>{
        if(child.type!=='text'||!child.value.includes('==')){walk(child);return [child]}
        return child.value.split(/==([^=\n]+)==/).map((value,i)=>i%2?
          {type:'mark',data:{hName:'mark'},children:[{type:'text',value}]}:{type:'text',value})
      })
    }
    walk(tree)
  }
}
const plugins=[gfm,remarkFormulas,highlight]
export default memo(function Render({raw,openLink,tasks=false,images}){
  useLanguage()
  return <ReactMarkdown remarkPlugins={plugins} skipHtml components={{'frock-math':FormulaNode,pre:CodeBlock,table:NoteTable,
    input:({checked})=><input type="checkbox" checked={!!checked} readOnly disabled={!tasks} aria-label={checked?loc('标记为未完成','Mark as incomplete'):loc('标记为已完成','Mark as complete')}/>,
    a:({href,children})=>!openLink?<span>{children}</span>:<a href={href} onClick={e=>{e.preventDefault();if(/^https?:/i.test(href))openLink(href)}}>{children}</a>,
    img:props=>images?<NoteImage {...props} images={images}/>:<span>{props.alt||loc('图片','Image')}</span>
  }}>{raw}</ReactMarkdown>
},(a,b)=>a.raw===b.raw&&a.tasks===b.tasks&&a.images===b.images)
