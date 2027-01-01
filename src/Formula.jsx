import {memo} from 'react'
import {mathSpans} from './mathSyntax'
import {formulaHTML} from './mathRender'

export const Formula=memo(function Formula({value,display=false,from}){
  const html=formulaHTML(value,display)
  return <span className={'frock-math'+(display?' is-display':'')+(!html?' is-invalid':'')}
    data-math-start={from} data-formula={value}
    {...(html?{dangerouslySetInnerHTML:{__html:html}}:{children:value})}/>
})

export function FormulaText({text}){
  const spans=mathSpans(text)
  if(!spans.length)return text
  const pieces=[]
  let pos=0
  for(const {from,to,value} of spans){
    pieces.push(text.slice(pos,from),<Formula key={from} from={from} value={value}/>)
    pos=to
  }
  return <>{pieces}{text.slice(pos)}</>
}

export function FormulaNode({node}){
  const {value,kind,offset}=node.properties
  return <Formula from={offset} display={kind==='display'} value={value}/>
}
