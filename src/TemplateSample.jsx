import {useMemo} from 'react'
import DiagramPreview from './DiagramPreview'
import {buildDrawing} from './ai/diagramPlan'
import {makeLogicDoc} from './logicModel'

// Render with the same layout engine used to insert the editable template.
export default function TemplateSample({kind,template,standard}){
  const spacing=standard.spacing
  const drawing=useMemo(()=>{
    const empty=kind==='board'?{nodes:[],edges:[]}:makeLogicDoc('blank',kind)
    return buildDrawing(empty,JSON.stringify(template.plan),false,{spacing})
  },[kind,template,spacing])
  return <DiagramPreview doc={drawing.doc} added={drawing.added}/>
}
