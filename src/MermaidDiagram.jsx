import {useEffect,useLayoutEffect,useRef,useState} from 'react'
import {t as loc,useLanguage} from './i18n.js'
import {recall,remember} from './readingPosition'
import {diagramIssue} from './mermaidSource.js'
import {bindDiagramPan,diagramCenter,diagramLevels,diagramWidth,restoreDiagramCenter,savedDiagramZoom} from './diagramZoom.js'
import Icon from './Icons'
import './MermaidDiagram.css'

let library,serial=0
function renderer(){
  library??=import('mermaid').then(({default:mermaid})=>{
    mermaid.initialize({
      startOnLoad:false,securityLevel:'strict',htmlLabels:false,suppressErrorRendering:true,maxEdges:250,
      themeCSS:'.edgeLabel .label rect.background { fill: #fff !important; opacity: 1 !important; }',
      theme:'base',themeVariables:{
        fontFamily:'system-ui, sans-serif',fontSize:'15px',
        primaryColor:'#f0effc',primaryBorderColor:'#8077ba',primaryTextColor:'#302e46',
        secondaryColor:'#edf5fa',tertiaryColor:'#f6f7fb',lineColor:'#65677c',edgeLabelBackground:'#ffffff'
      }
    })
    return mermaid
  }).catch(error=>{library=undefined;throw error})
  return library
}

async function draw(mermaid,source){
  // Mermaid measures text in the DOM. Keep its temporary SVG outside all editable surfaces.
  const host=document.createElement('div')
  host.className='mermaid-measure'
  host.setAttribute('aria-hidden','true')
  document.body.append(host)
  try{
    const {svg}=await mermaid.render('frock-diagram-'+(++serial),source,host)
    // A standalone image keeps diagram links and scripts out of the editor.
    const url='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg)
    const image=new Image()
    image.src=url
    await image.decode()
    // Percentage-sized Mermaid SVGs otherwise expand two tiny nodes to fill the page.
    const width=Number(/\bviewBox="[^" ]+ [^" ]+ ([\d.]+) /.exec(svg)?.[1])
    return {url,width:width>0?Math.ceil(width):image.naturalWidth}
  }finally{host.remove()}
}

function message(issue){
  switch(issue){
    case 'empty':return loc('输入 Mermaid 代码后，图表会显示在这里。','Enter Mermaid code to see the diagram.')
    case 'size':return loc('图表超过 12,000 个字符，请拆成几张小图。','Split this diagram into smaller ones of up to 12,000 characters.')
    case 'config':return loc('请移除图表的自定义配置后再预览。','Remove custom diagram configuration to preview.')
    case 'load':return loc('图表组件加载失败，请收起后重新展开。','Could not load Mermaid. Collapse and reopen to retry.')
    case 'syntax':return loc('无法绘制图表，请检查 Mermaid 语法。修改后会自动重试。','Check the Mermaid syntax. The preview updates as you edit.')
    default:return loc('正在绘制图表…','Drawing diagram…')
  }
}

// The editor passes an ordinal within the note, independent of character offsets
// so that typing before a block or editing its code does not reset its disclosure.
export default function MermaidDiagram({source,fileKey,index}){
  useLanguage()
  const [folded,fold]=useState(()=>!!recall(fileKey).foldedDiagrams?.includes(index))
  const [percent,setPercent]=useState(()=>savedDiagramZoom(recall(fileKey).diagramZoom,index))
  const step=diagramLevels.indexOf(percent)
  const body=useRef(null),image=useRef(null),center=useRef(null)
  const [result,setResult]=useState(null)
  const text=source.trim(),issue=diagramIssue(text)
  const current=result?.text===text
  const rendered=current&&!!result?.url
  const visible=!folded&&!issue&&!!result?.url
  useEffect(()=>{
    if(folded||issue||rendered)return
    let active=true
    const timer=setTimeout(async()=>{
      let mermaid
      try{
        mermaid=await renderer()
        if(!active)return
        const image=await draw(mermaid,text)
        if(active)setResult({text,...image})
      }catch{
        if(active)setResult({text,error:mermaid?'syntax':'load'})
      }
    },260)
    return ()=>{active=false;clearTimeout(timer)}
  },[text,folded,issue,rendered])
  useLayoutEffect(()=>{
    if(visible)return bindDiagramPan(body.current,image.current)
  },[visible])
  useLayoutEffect(()=>{
    restoreDiagramCenter(body.current,image.current,center.current)
    center.current=null
  },[percent])
  function zoom(next){
    if(!next||!image.current||next===percent)return
    center.current=diagramCenter(body.current,image.current)
    if(fileKey&&index!=null){
      const diagramZoom={...recall(fileKey).diagramZoom}
      if(next===100)delete diagramZoom[index]
      else diagramZoom[index]=next
      remember(fileKey,{diagramZoom})
    }
    setPercent(next)
  }
  function toggle(){
    // Never flash the old diagram after changing code with the preview closed.
    if(folded&&!current)setResult(null)
    if(fileKey){
      const hidden=new Set(recall(fileKey).foldedDiagrams)
      if(folded)hidden.delete(index)
      else hidden.add(index)
      remember(fileKey,{foldedDiagrams:[...hidden]})
    }
    fold(!folded)
  }
  const label=folded?loc('展开图表','Expand diagram'):loc('收起图表','Collapse diagram')
  const smaller=loc('缩小图表','Zoom out of diagram'),larger=loc('放大图表','Zoom into diagram')
  const reset=loc('恢复到 100%','Reset to 100%')
  return <div className="markdown-diagram" contentEditable={false}>
    <div className="diagram-header" onPointerDown={e=>e.stopPropagation()}
      onMouseDown={e=>{e.preventDefault();e.stopPropagation()}} onClick={e=>e.stopPropagation()}>
      <span className="diagram-name"><Icon name="flowchart" size={15}/><span>Mermaid</span></span>
      {visible&&<div className="diagram-zoom" role="group" aria-label={loc('图表缩放','Diagram zoom')}>
        <button type="button" title={smaller} aria-label={smaller} disabled={step===0}
          onClick={()=>zoom(diagramLevels[step-1])}><Icon name="minus" size={15}/></button>
        <button type="button" className="diagram-percent" title={reset} aria-label={percent+'% · '+reset} aria-live="polite"
          onClick={()=>zoom(100)}>{percent}%</button>
        <button type="button" title={larger} aria-label={larger} disabled={step===diagramLevels.length-1}
          onClick={()=>zoom(diagramLevels[step+1])}><Icon name="plus" size={15}/></button>
      </div>}
      <button type="button" className="diagram-disclosure" aria-expanded={!folded} aria-label={label} title={label} onClick={toggle}>
        <span>{label}</span><Icon name={folded?'chevronRight':'chevronDown'} size={14}/>
      </button>
    </div>
    {!folded&&<div className="diagram-body" ref={body} aria-busy={!issue&&!current}>
      {visible?<img ref={image} draggable={false} alt={loc('Mermaid 图表','Mermaid diagram')}
        style={{width:diagramWidth(result.width,percent)}} src={result.url}/>:
        <span role="status">{message(issue||(current&&result?.error))}</span>}
    </div>}
  </div>
}
