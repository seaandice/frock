import {t} from '../i18n.js'
import {checkCircuit} from './circuitCheck.js'
import {sharedNodes,diagramKind,drawingMessages} from './diagramPlan.js'

export function reviewDrawing(drawing,question,share=false){
  const {added,missingLabels}=drawing
  const checked=checkCircuit(drawing,question)
  const fresh=new Set(added.nodes.map(n=>n.id))
  const connected=new Set(added.edges.flatMap(e=>[e.fromNode,e.toNode]))
  const linked=[...connected].some(id=>!fresh.has(id))
  const issues=[...checked.warnings]
  if(share&&!linked&&/补全|补充|接到|接入|接上|连接|扩展|延伸|追加|引出|加一个|加上|接一个|extend|attach/i.test(question)){
    issues.push(t('新内容没有接到原图。请核对是否需要从已有节点引出连线。','No connections to the original diagram. Check whether a new wire should start from an existing node.'))
  }
  if(diagramKind(drawing.doc)!=='circuit'){
    const isolated=added.nodes.filter(n=>!connected.has(n.id)).length
    if(isolated&&added.nodes.length>1)issues.push(t('有 ','')+isolated+t(' 个新增节点没有连线。',' new nodes have no connections.'))
    const decisions=added.nodes.filter(n=>n.moyuLogic==='decision'&&added.edges.filter(e=>e.fromNode===n.id).length<2)
    if(decisions.length)issues.push(t('判断节点「','Decision “')+decisions[0].text+t('」缺少分支，请检查条件和去向。','” has a missing branch. Check the conditions and destinations.'))
  }
  if(missingLabels)issues.push(t('有 ','')+missingLabels+t(' 条连线缺少标注。',' connections are missing labels.'))
  const failed=checked.truth?.rows.filter(row=>!row.ok)||[]
  // Compare names locally. This hint must never be sent to the model.
  const repeated=!linked&&added.nodes.length>=2&&hasAllNames(drawing.doc.nodes,fresh,added.nodes)
  return {truth:checked.truth,issues,failed,repeated}
}

function hasAllNames(nodes,fresh,added){
  const key=n=>[n.moyuLogic||'card',String(n.moyuTitle||n.text||'').trim()].join('/')
  const counts=new Map()
  for(const n of nodes){
    if(!fresh.has(n.id))counts.set(key(n),(counts.get(key(n))||0)+1)
  }
  return added.every(n=>{
    const k=key(n),count=counts.get(k)
    if(!count)return false
    counts.set(k,count-1)
    return true
  })
}

// Only the validated additions go back to the model. Keep the same old1…
// aliases as the initial request, never the saved file's IDs or layout.
function proposedPlan(base,added,share){
  const names=new Map()
  if(share===true)sharedNodes(base).forEach((node,i)=>names.set(node.id,'old'+(i+1)))
  const nodes=added.nodes.map((n,i)=>{
    const id='n'+(i+1)
    names.set(n.id,id)
    return {id,kind:n.moyuLogic||'card',text:n.text,...(n.moyuTitle?{title:n.moyuTitle}:{}),...(n.moyuLogic?{}:{color:n.color})}
  })
  const edges=added.edges.map(e=>{
    const from=names.get(e.fromNode),to=names.get(e.toNode)
    if(!from||!to)throw new Error(t('参考范围已变化，请重新生成。','References changed. Please regenerate.'))
    return {from,to,label:e.label||''}
  })
  return {nodes,edges}
}

export function correctionMessages(doc,question,share,standard,preview){
  if(doc!==preview.base)throw new Error(t('原图已经变化，请重新生成。','Diagram changed. Please regenerate.'))
  const messages=drawingMessages(doc,question,share,standard)
  const {issues,truth,failed}=preview.review
  const parts=['根据以下检查结果修正上一版。保留正确部分，返回完整的新增节点和全部新增连线。',...issues]
  if(failed.length)parts.push('请修改真实接线，不能只修改公式文字。')
  if(failed.length)parts.push('引脚顺序为 '+truth.inputNames.join(' ')+' → '+truth.outputNames.join(' ')+'。错误输入和期望值为 '+JSON.stringify(failed))
  return [...messages,{role:'assistant',content:JSON.stringify(proposedPlan(doc,preview.added,share))},
    {role:'user',content:parts.join('\n')}]
}
