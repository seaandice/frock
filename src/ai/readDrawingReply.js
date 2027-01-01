import {t} from '../i18n.js'
import {importLogic} from '../logicModel.js'

const invalid=()=>new Error(t('请让模型返回一份完整的绘图数据，再重新生成。','Ask the model for complete drawing data, then regenerate.'))
const mermaid=/^(?:flowchart|graph)\s+(?:LR|RL|TD|TB|BT)\b/i

// Only discard ordinary commentary. Never peel a candidate out of an
// array, an HTML element, a second diagram, or a script.
function prose(text){
  return /^[\p{L}\p{N}\s，。：！？、；（）「」“”‘’《》·—….!?:,'*#_-]*$/u.test(text)&&
    !/\b(?:javascript|data|file|https?):|\b(?:flowchart|graph)\s+(?:LR|RL|TD|TB|BT)\b/i.test(text)
}

export function readDrawingReply(reply,kind){
  if(typeof reply!=='string'||!reply.trim())throw new Error(t('模型没有返回图形，请重新生成。','The model returned no drawing. Please regenerate.'))
  if(reply.length>32768)throw new Error(t('内容太长，请分几次绘制。','Content too long. Draw it in smaller parts.'))
  let raw=reply.trim()
  if(/^<think>/i.test(raw)){
    const end=raw.search(/<\/think>/i)
    if(end<0||/<think>/i.test(raw.slice(7,end)))throw invalid()
    raw=raw.slice(end+8).trim()
  }

  let diagram=mermaid.test(raw)
  if(!diagram){
    // Parse the entire outer span once. JSON.parse handles quoted braces
    // and escapes and rejects concatenated or incomplete objects.
    const brace=raw.indexOf('{'),tick=raw.indexOf('```')
    const fenced=tick!==-1&&(brace===-1||tick<brace)
    const start=fenced?tick:brace
    const end=raw.lastIndexOf(fenced?'```':'}')
    if(start<0||end<=start||!prose(raw.slice(0,start))||!prose(raw.slice(end+(fenced?3:1))))throw invalid()
    if(fenced){
      raw=raw.slice(start+3,end).trim()
      diagram=/^mermaid\b/i.test(raw)
      raw=raw.replace(/^(?:json|mermaid)\b/i,'').trim()
      if(diagram&&raw.includes('```'))throw invalid()
    }else raw=raw.slice(start,end+1)
  }
  if(!diagram){
    try{return JSON.parse(raw)}catch{throw invalid()}
  }
  if(kind==='board')throw new Error(t('请在电路图或自由逻辑图中使用 Mermaid。','Mermaid requires a circuit or freeform diagram.'))
  const graph=importLogic(raw,kind)
  return {nodes:graph.nodes.map(n=>({id:n.id,kind:n.moyuLogic,text:n.text})),
    edges:graph.edges.map(e=>({from:e.fromNode,to:e.toNode,label:e.label}))}
}
