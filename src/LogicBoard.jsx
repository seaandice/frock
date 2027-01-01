import {t,useLanguage} from './i18n.js'
import {useLayoutEffect, useMemo, useRef, useState} from 'react'
import {createPortal} from 'react-dom'
import Icon from './Icons'
import {arrowHead,colorOf,id} from './canvas'
import {fitNodes,localPointer,zoomAt} from './inlineViewport'
import {arrangeLogic,importLogic,logicMode,makeLogicDoc} from './logicModel'
import {circuitCaption} from './logicLabels'
import {logicRoutes} from './logicRoutes'
import {dropSide,inputSide,reverseWire} from './circuitPorts'
import {appendLogic,fitLogic,freeRoles,nodeName,placeNode,removeLogic,renameNode,roleOf,roles} from './logicEdits'
import {useSettings} from './studioPreferences'
import './LogicBoard.css'

function RoleIcon({kind}){
  return <svg width="17" height="17" viewBox="0 0 20 20" data-role={kind} aria-hidden="true" fill="none"
    stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
    {kind==='topic'?<rect x="1" y="4.5" width="18" height="11" rx="5.5"/>:
      kind==='step'?<rect x="2" y="4" width="16" height="12" rx="2"/>:
      kind==='decision'?<path d="M10 2 19 10 10 18 1 10Z"/>:
      kind==='input'?<><circle cx="8" cy="10" r="5"/><path d="M13 10h5"/></>:
      kind==='output'?<><rect x="6" y="5" width="12" height="10" rx="3"/><path d="M2 10h4"/></>:
      <path d="M5 4h5a6 6 0 0 1 0 12H5z M1 7h4 M1 13h4 M16 10h3"/>}
  </svg>
}

function Tool({label,icon,children,onClick,active,disabled}){
  return <button type="button" title={label} aria-label={label} aria-pressed={active} disabled={disabled}
    onPointerDown={e=>e.preventDefault()} onClick={onClick}>
    {icon&&<Icon name={icon} size={16}/>}{children}
  </button>
}

function LogicDialog({mode,draft,occupied,apply,close}){
  useLanguage()
  const flowSample=t('flowchart LR\n  A((学习复盘)) --> B[合上笔记复述]\n  B --> C{能讲清吗}\n  C -->|能| D[整理要点]\n  C -->|不能| E[查漏补缺]\n  E -->|再试| B','flowchart LR\n  A((Study review)) --> B[Recall without notes]\n  B --> C{Can you explain it?}\n  C -->|Yes| D[Summarize]\n  C -->|No| E[Review gaps]\n  E -->|Retry| B')
  const gates=[t('与门 AND','AND'),t('或门 OR','OR'),t('非门 NOT','NOT'),t('异或门 XOR','XOR'),t('与非门 NAND','NAND'),t('或非门 NOR','NOR'),t('同或门 XNOR','XNOR')]
  const halfAdderSample=t('flowchart LR\n  A((输入 A)) -->|A| XOR["异或门 XOR"]\n  B((输入 B)) -->|B| XOR\n  A -->|A| AND["与门 AND"]\n  B -->|B| AND\n  XOR -->|"S = A ⊕ B"| S["和 S"]\n  AND -->|"C = A ∧ B"| C["进位 C"]','flowchart LR\n  A((Input A)) -->|A| XOR["XOR"]\n  B((Input B)) -->|B| XOR\n  A -->|A| AND["AND"]\n  B -->|B| AND\n  XOR -->|"S = A ⊕ B"| S["S"]\n  AND -->|"C = A ∧ B"| C["C"]')
  const dialog=useRef(null)
  const free=mode==='free'
  const sample=free?flowSample:halfAdderSample
  const [value,setValue]=useState(draft.value||'')
  const [kind,setKind]=useState(draft.kind||(free?'step':'gate'))
  const [error,setError]=useState('')
  const mermaid=draft.type==='import',edge=draft.type==='edge'
  const title=mermaid?t('导入 Mermaid','Import Mermaid'):edge?(free?t('关系与条件','Relationship & condition'):t('信号与公式','Signal & formula')):draft.type==='new'?t('添加节点','Add node'):t('编辑节点','Edit node')
  useLayoutEffect(()=>{
    const el=dialog.current
    el.showModal()
    const field=el.querySelector('input,textarea')
    field.focus()
    field.select()
    return ()=>el.close()
  },[])
  function submit(e){
    e.preventDefault()
    const text=value.trim()
    if(!edge&&!text)return setError(mermaid?t('请粘贴流程图代码。','Paste the flowchart code.'):t('请输入节点名称。','Enter a node name.'))
    try{
      const graph=mermaid?importLogic(text,mode):null
      apply({text,kind,graph})
    }catch(err){setError(err.message)}
  }
  return createPortal(<dialog className="logic-dialog" ref={dialog} aria-label={title}
    onCancel={e=>{e.preventDefault();close()}} onKeyDown={e=>e.stopPropagation()}
    onPointerDown={e=>e.stopPropagation()}>
    <form onSubmit={submit}>
      <header><Icon name={mermaid?'codeBlock':edge?'routeElbow':'pen'} size={18}/>{title}</header>
      {mermaid?<><p>{t('粘贴 flowchart 或 graph 代码。','Paste flowchart or graph code. ')}{free?t('用双圆括号标记主题、方括号标记步骤、花括号标记判断。','Use double parentheses for topics, brackets for steps, and braces for decisions.'):t('支持箭头、信号标注和输入、逻辑门、输出三类节点。','Supports arrows, signal labels, inputs, logic gates, and outputs.')}</p>
        <textarea aria-label={t('Mermaid 代码','Mermaid code')} value={value} spellCheck={false} placeholder={sample} onChange={e=>setValue(e.target.value)}/>
        <button type="button" onClick={()=>setValue(sample)} className="logic-example">{free?t('填入学习复盘示例','Use study review example'):t('填入半加器示例','Use half adder example')}</button>
        {occupied&&<p>{t('新图会追加在当前图的右侧，原有节点保留在原位。','The new diagram will appear on the right. Existing nodes stay in place.')}</p>}</>:
        <>{!edge&&<div className="logic-roles">{Object.entries(free?freeRoles:roles).map(([key,label])=>
          <Tool key={key} label={label} active={kind===key} onClick={()=>setKind(key)}>
            <RoleIcon kind={key}/>{label}</Tool>)}</div>}
          <input aria-label={edge?t('连线标签','Connection label'):t('节点名称','Node name')} value={value} placeholder={edge?(free?t('例如 已掌握，可留空','e.g. Mastered (optional)'):t('例如 S = A ⊕ B，可留空','e.g. S = A ⊕ B (optional)')):free?t('输入名称','Enter a name'):t('输入名称或符号','Enter a name or symbol')}
            onChange={e=>setValue(e.target.value)}/>
          {!edge&&!free&&kind==='gate'&&<div className="lg-gates" role="group" aria-label={t('常用逻辑门','Common gates')}>
            {gates.map(gate=><button type="button" key={gate} title={gate} aria-label={gate} aria-pressed={value===gate}
              onClick={()=>{setValue(gate);setError('');dialog.current.querySelector('input').focus()}}>
              {gate.split(' ').at(-1)}</button>)}
          </div>}</>}
      {error&&<p role="alert">{error}</p>}
      <footer><button type="button" onClick={close}>{t('取消','Cancel')}</button>
        <button type="submit">{mermaid?(occupied?t('追加到右侧','Add on right'):t('导入逻辑图','Import diagram')):draft.type==='new'?t('添加','Add'):t('完成','Done')}</button></footer>
    </form>
  </dialog>,document.body)
}

function NodeText({node,scale,free}){
  const name=nodeName(node)
  const parts=!free&&circuitCaption(name,roleOf(node))
  const compact=node.width*scale<44||node.height*scale<35
  return <div className="lg-caption" style={{fontSize:Math.max(15,Math.min(26,12/scale))}}>
    {parts?.description&&!compact&&<span>{parts.description}</span>}
    <strong data-symbol={!!parts}>{parts?parts.symbol:name}</strong>
  </div>
}

function Lines({mode,nodes,edges,selected,scale,preview,startId,endId,side}){
  const free=mode==='free'
  // Preview every affected wire in its final slot, without storing a draft
  // in the document or rerouting for each pixel within the same side.
  const {paths,snapped}=useMemo(()=>{
    const target=startId&&endId&&startId!==endId&&mode==='circuit'
    const wire=target&&edges.find(e=>e.fromNode===startId&&e.toNode===endId)
    const next=target&&!wire&&{id:'',fromNode:startId,toNode:endId,toSide:side,moyuRoute:'elbow'}
    const paths=logicRoutes(nodes,next?[...edges,next]:edges,mode)
    return {paths,snapped:target?paths.get((wire||next).id):null}
  },[startId,endId,side,mode,nodes,edges])
  const size=Math.max(7,Math.min(16,9/scale))
  const highlight=e=>e.id===selected?.edge||e.fromNode===selected?.node||e.toNode===selected?.node
  return <svg className="lg-lines" width="1" height="1" aria-label={free?t('关系连线','Relationship'):t('信号连线','Wire')}
    strokeLinecap={free?'round':'butt'} strokeLinejoin={free?'round':'miter'}>
    {edges.map(edge=>{
      const path=paths.get(edge.id)
      if(!path)return null
      return <g key={edge.id} data-logic-edge={edge.id} data-hot={highlight(edge)} style={{'--lg-line':colorOf(edge.color)}}>
        <path d={path.d} className="lg-gap"/>
        <path d={path.d} className="lg-wire" strokeDasharray={edge.moyuDashed?'6 4':undefined}/>
        {edge.toEnd!=='none'&&<path fill="currentColor" d={arrowHead(path.end,Math.min(size,path.arrowLimit??size))}/>}
        {edge.fromEnd==='arrow'&&<path fill="currentColor" d={arrowHead(path.start,size)}/>}
        <path d={path.d} className="lg-hit" strokeWidth={Math.max(9,Math.min(26,13/scale))}>
          <title>{edge.label||(free?t('双击标注关系','Double-click to label relationship'):t('双击标注信号','Double-click to label signal'))}</title></path>
      </g>
    })}
    {edges.map(edge=>{
      const label=paths.get(edge.id)?.label
      if(!label||scale<.62&&!highlight(edge))return null
      const {x,y,width,height,text}=label
      return <g key={edge.id} className="lg-signal" data-hot={highlight(edge)} data-logic-edge={edge.id}
        transform={'translate('+x+','+y+')'}>
        <title>{edge.label}</title>
        <rect x={-width/2} y={-height/2} width={width} height={height} rx={Math.min(7,height/2)}/>
        <text textAnchor="middle" dominantBaseline="central">{text}</text>
      </g>
    })}
    {preview&&<path d={snapped?.d||preview} className="lg-pending"/>}
    {snapped&&<path className="lg-preview-tip" d={arrowHead(snapped.end,Math.min(size,snapped.arrowLimit??size))}/>}
  </svg>
}

// Both hosts supply their existing document, viewport, history and save policy.
// Selection, gestures and the import dialog never become part of a .canvas file.
export default function LogicBoard({doc,change,view,setView,selection,select,history,canUndo,canRedo,inline,versions}){
  useLanguage()
  const host=useRef(null),pointer=useRef(null)
  const [dragged,setDragged]=useState(null)
  const [wiring,setWiring]=useState(false)
  const [point,setPoint]=useState(null)
  const [draft,setDraft]=useState(null)
  const [hand,setHand]=useState(false)
  const [warning,warn]=useState('')
  const prefs=useSettings()
  const {x,y,k}=view
  const mode=logicMode(doc),free=mode==='free'
  const modeName=free?t('自由画布','Freeform canvas'):t('电路图','Circuit')
  const nodes=useMemo(()=>dragged?doc.nodes.map(n=>n.id===dragged.id?dragged:n):doc.nodes,[doc.nodes,dragged])
  const node=nodes.find(n=>n.id===selection?.node)
  const edge=doc.edges.find(e=>e.id===selection?.edge)
  const source=wiring&&node
  const size=()=>({w:host.current.clientWidth,h:host.current.clientHeight-(inline?48:0)})
  function world(p){
    return {x:(p.x-x)/k,y:(p.y-y)/k}
  }
  function focus(){host.current?.focus({preventScroll:true})}
  function fit(items=nodes){
    const {w,h}=size()
    setView(inline?fitNodes(items,w,h):fitLogic(items,w,h))
    focus()
  }
  function zoom(factor){
    const {w,h}=size()
    setView(v=>zoomAt(v,factor,w/2,h/2))
    focus()
  }
  function reset(){
    pointer.current=null
    setDragged(null)
    setPoint(null)
    setWiring(false)
    warn('')
  }
  function undo(back){
    reset()
    select(null)
    history(back)
    focus()
  }
  function remove(){
    if(!node&&!edge)return
    change(removeLogic(doc,selection))
    select(null)
    reset()
    focus()
  }
  function newNode(kind,at){
    const {w,h}=size()
    reset()
    setDraft({type:'new',kind,at:at||world({x:w/2,y:h/2})})
  }
  function edit(item=node,wire=edge){
    reset()
    if(item)setDraft({type:'node',key:item.id,value:nodeName(item),kind:roleOf(item)})
    else if(wire)setDraft({type:'edge',key:wire.id,value:wire.label})
  }
  function close(){
    setDraft(null)
    // The stage is inert until the modal has closed. Restore the history target then.
    queueMicrotask(focus)
  }
  function insert(graph){
    const next=appendLogic(doc,graph)
    change(next)
    reset()
    select(null)
    fit(next.nodes)
  }
  function apply({text,kind,graph}){
    if(graph)insert(graph)
    else if(draft.type==='new'){
      const next=placeNode(doc,kind,text,draft.at)
      const n=next.nodes.at(-1)
      change(next)
      select({node:n.id})
      const {w,h}=size()
      if(n.x*k+x<0||n.y*k+y<0||(n.x+n.width)*k+x>w||(n.y+n.height)*k+y>h)fit(next.nodes)
    }else if(draft.type==='edge'){
      change({...doc,edges:doc.edges.map(e=>e.id===draft.key?{...e,label:text}:e)})
    }else{
      change({...doc,nodes:doc.nodes.map(n=>n.id===draft.key?renameNode(n,kind,text):n)})
    }
    close()
  }
  function connect(from,to,side){
    if(!from||from===to)return
    const existing=doc.edges.find(e=>e.fromNode===from&&e.toNode===to)
    reset()
    if(existing){
      select({edge:existing.id})
      warn(t('这两个节点已连接，双击连线可修改标注。','These nodes are connected. Double-click the line to edit its label.'))
      return
    }
    const wire={id:id(),fromNode:from,toNode:to,label:'',moyuRoute:free?'curve':'elbow'}
    if(!free&&side)wire.toSide=side
    change({...doc,edges:[...doc.edges,wire]})
    select({edge:wire.id})
  }
  function chooseWire(){
    if(wiring)reset()
    else{setWiring(true);setPoint(null);warn('')}
    focus()
  }
  function arrange(){
    reset()
    const next=arrangeLogic(doc)
    if(next.nodes.some((n,i)=>n.x!==doc.nodes[i]?.x||n.y!==doc.nodes[i]?.y))change(next)
    fit(next.nodes)
  }
  function sideAt(e,el){
    if(!free&&el)return dropSide(el.getBoundingClientRect(),e.clientX,e.clientY)
  }
  function begin(e){
    e.stopPropagation()
    if(pointer.current||e.button>1||e.target.closest('button,.lg-panel'))return
    const at=localPointer(host.current,e.clientX,e.clientY)
    const el=e.target.closest('[data-logic-node]')
    const target=el?.dataset.logicNode
    const wire=e.target.closest('[data-logic-edge]')?.dataset.logicEdge
    const item=nodes.find(n=>n.id===target)
    const pan=hand||e.button===1
    warn('')
    focus()
    if(!pan&&item&&(wiring||e.target.closest('.lg-pin'))){
      e.preventDefault()
      if(source&&item.id!==source.id){connect(source.id,item.id,sideAt(e,el));return}
      select({node:item.id})
      setWiring(true)
      setPoint(null)
      pointer.current={id:e.pointerId,kind:'wire',item,at}
      return
    }
    if(!pan&&wire){
      select({edge:wire})
      reset()
      return
    }
    if(!pan){
      select(item?{node:item.id}:null)
      reset()
    }
    pointer.current={id:e.pointerId,kind:item&&!pan?'move':'pan',item,view,at,doc}
  }
  function trackWire(e,at){
    const dest=free?null:document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-logic-node]')
    const target=dest&&host.current.contains(dest)?dest.dataset.logicNode:null
    setPoint({...world(at),target,side:target?sideAt(e,dest):undefined})
  }
  function move(e){
    const drag=pointer.current
    if(!drag&&!source)return
    const at=localPointer(host.current,e.clientX,e.clientY)
    if(!drag){trackWire(e,at);return}
    if(e.pointerId!==drag.id)return
    const dx=at.x-drag.at.x,dy=at.y-drag.at.y
    if(!drag.moved){
      if(Math.hypot(dx,dy)<3)return
      drag.moved=true
      if(host.current.hasPointerCapture(e.pointerId)===false&&e.isTrusted)host.current.setPointerCapture(e.pointerId)
    }
    if(drag.kind==='pan')setView({...drag.view,x:drag.view.x+dx,y:drag.view.y+dy})
    else if(drag.kind==='wire')trackWire(e,at)
    else{
      const n=drag.item
      const step=prefs.snap&&!e.altKey?8:1
      drag.placed={...n,x:n.x+Math.round(dx/drag.view.k/step)*step,y:n.y+Math.round(dy/drag.view.k/step)*step}
      setDragged(drag.placed)
    }
  }
  function finish(e){
    const drag=pointer.current
    if(!drag||drag.id!==e.pointerId)return
    pointer.current=null
    setDragged(null)
    if(!drag.moved)return
    if(drag.kind==='wire'){
      const el=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-logic-node]')
      if(el&&host.current.contains(el))connect(drag.item.id,el.dataset.logicNode,sideAt(e,el))
      else reset()
    }else if(drag.placed&&doc===drag.doc){
      change({...doc,nodes:doc.nodes.map(n=>n.id===drag.item.id?drag.placed:n)})
    }
  }
  function doubleClick(e){
    e.stopPropagation()
    if(e.target.closest('.lg-panel,button')||wiring||hand)return
    const key=e.target.closest('[data-logic-node]')?.dataset.logicNode
    const line=e.target.closest('[data-logic-edge]')?.dataset.logicEdge
    if(key)edit(nodes.find(n=>n.id===key),null)
    else if(line)edit(null,doc.edges.find(w=>w.id===line))
    else newNode(free?'step':'gate',world(localPointer(host.current,e.clientX,e.clientY)))
  }
  function keys(e){
    if(e.isComposing||draft||e.target.closest('select'))return
    const key=e.key.toLowerCase(),mod=e.metaKey||e.ctrlKey
    if(e.target.closest('button')&&(key==='enter'||key===' '))return
    if(mod&&key==='z')undo(!e.shiftKey)
    else if(mod&&['+','=','-','0'].includes(key))zoom(key==='0'?1/k:key==='-'?.8:1.25)
    else if(mod||e.altKey)return
    else if(key==='escape'){reset();select(null)}
    else if(key==='delete'||key==='backspace')remove()
    else if(key==='enter'&&(node||edge))edit()
    else if(key==='c'&&!e.repeat)chooseWire()
    else if(key==='v')reset()
    else if(key==='n'&&!e.repeat)newNode(free?'step':'gate')
    else if(key==='0')fit()
    else if(key==='f'&&node)fit([node])
    else if(key===' ')setHand(true)
    else if(node&&['arrowup','arrowdown','arrowleft','arrowright'].includes(key)){
      const inc=e.shiftKey?10:1
      const dx=key==='arrowright'?inc:key==='arrowleft'?-inc:0
      const dy=key==='arrowdown'?inc:key==='arrowup'?-inc:0
      change({...doc,nodes:doc.nodes.map(n=>n===node?{...n,x:n.x+dx,y:n.y+dy}:n)})
    }else return
    e.preventDefault()
    e.stopPropagation()
  }
  let preview
  if(source&&point){
    const sx=source.x+source.width/2,sy=source.y+source.height/2,mx=(sx+point.x)/2
    preview='M '+sx+' '+sy+(free?' C '+mx+' '+sy+' '+mx+' '+point.y+' '+point.x+' '+point.y:
      Math.abs(point.x-sx)*source.height>=Math.abs(point.y-sy)*source.width?
        ' H '+point.x+' V '+point.y:' V '+point.y+' H '+point.x)
  }
  const toolbar=<div className="lg-panel lg-tools" role="toolbar" aria-label={t('逻辑图工具','Diagram tools')}>
    {Object.entries(free?freeRoles:roles).map(([kind,label])=><Tool key={kind} label={t('添加','Add ')+label} onClick={()=>newNode(kind)}>
      <RoleIcon kind={kind}/><span>{label}</span>
    </Tool>)}
    <i/>
    <Tool label={t('连接节点','Connect nodes')} icon={free?'routeCurve':'routeElbow'} active={wiring} onClick={chooseWire}><span>{t('连线','Connect')}</span></Tool>
    <Tool label={t('自由整理','Arrange nodes')} icon="routeAuto" disabled={nodes.length<2} onClick={arrange}><span>{t('整理','Arrange')}</span></Tool>
    <Tool label={t('导入 Mermaid','Import Mermaid')} icon="codeBlock" onClick={()=>{reset();setDraft({type:'import'})}}><span>Mermaid</span></Tool>
    {!inline&&<><i/><Tool label={t('撤销','Undo')} icon="undo" disabled={!canUndo} onClick={()=>undo(true)}/>
      <Tool label={t('重做','Redo')} icon="redo" disabled={!canRedo} onClick={()=>undo(false)}/></>}
  </div>
  return <div className="logic-editor" aria-label={modeName} data-logic-mode={mode} data-inline={!!inline} data-link={wiring} data-hand={hand}
    ref={host} tabIndex={0} onKeyDown={keys} onKeyUp={e=>{if(e.key===' ')setHand(false)}}
    onBlur={()=>setHand(false)} onPointerDown={begin} onPointerMove={move} onPointerUp={finish}
    onLostPointerCapture={e=>{if(pointer.current?.id===e.pointerId)reset()}}
    onPointerLeave={()=>{if(!pointer.current?.moved){pointer.current=null;setPoint(null)}}}
    onPointerCancel={reset} onDoubleClick={doubleClick}
    onContextMenu={e=>{
      e.stopPropagation()
      if(!e.target.closest('button')){e.preventDefault();if(wiring)reset();else doubleClick(e)}
    }}>
    <div className="lg-world" style={{transform:'translate('+x+'px,'+y+'px) scale('+k+')','--lg-stroke':Math.max(.8,Math.min(4,1.7/k))}}>
      <Lines mode={mode} nodes={nodes} edges={doc.edges} selected={selection} scale={k} preview={preview} startId={source?.id} endId={point?.target} side={point?.side}/>
      {nodes.map(n=><div key={n.id} className="lg-node" data-logic-node={n.id} data-role={roleOf(n)}
        data-drop-side={source&&source.id!==n.id&&point?.target===n.id?point.side:undefined}
        role="button" aria-label={nodeName(n)} tabIndex={0} aria-pressed={node===n}
        data-related={edge&&(n.id===edge.fromNode||n.id===edge.toNode)||undefined}
        data-tiny={n.width*k<23||n.height*k<17} title={nodeName(n)}
        onKeyDown={e=>{
          if(e.key!=='Enter'&&e.key!==' ')return
          e.preventDefault();e.stopPropagation()
          if(source)connect(source.id,n.id)
          else if(wiring)select({node:n.id})
          else {select({node:n.id});edit(n,null)}
        }}
        style={{left:n.x,top:n.y,width:n.width,height:n.height,'--lg-paint':colorOf(n.color)}}>
        {roleOf(n)==='decision'&&<svg className="lg-diamond" aria-hidden="true" viewBox={'0 0 '+n.width+' '+n.height}>
          <path d={'M 0 '+n.height/2+' L '+n.width/2+' 0 '+n.width+' '+n.height/2+' '+n.width/2+' '+n.height+' Z'}/>
        </svg>}
        <NodeText node={n} scale={k} free={free}/>
        <span aria-hidden="true" className="lg-pin" title={t('拖到另一节点连线','Drag to another node to connect')}>+</span>
      </div>)}
    </div>
    {!nodes.length&&<div className="lg-empty">
      <Icon name={free?'routeCurve':'routeElbow'} size={25}/><strong>{modeName}</strong>
      <span>{free?t('双击空白添加步骤，拖动节点旁的加号连接想法','Double-click the canvas to add a step. Drag + to connect ideas.'):t('双击空白添加逻辑门，拖动节点旁的加号接线','Double-click the canvas to add a gate. Drag + to connect wires.')}</span>
      <button type="button" onClick={()=>insert(makeLogicDoc(free?'flow':'halfAdder',mode))}>
        {free?t('从学习复盘开始','Start with a study review'):t('从半加器开始','Start with a half adder')}
      </button>
    </div>}
    {!inline&&toolbar}
    {(warning||wiring||node||edge)&&<div className="lg-panel lg-context">
      {warning||wiring?<><span>{warning||(source?(free?t('选择终点','Select a destination'):t('拖到边缘选输入侧，居中自动','Edge to pin · center for auto')):t('选择起点，再选择终点','Select a start, then a destination'))}</span>
        <Tool icon="close" label={t('取消','Cancel')} onClick={reset}/></>:<>
        <span>{node?nodeName(node):edge.label||(free?t('未标注关系','Unlabeled relationship'):t('未标注信号','Unlabeled signal'))}</span>
        <Tool label={edge?(free?t('编辑关系','Edit relationship'):t('编辑信号','Edit signal')):t('编辑节点','Edit node')} icon="pen" onClick={()=>edit()}/>
        {node&&<Tool label={t('从这里连线','Connect from here')} icon="link" onClick={chooseWire}/>}
        {edge&&!free&&<select className="lg-input-side" aria-label={t('输入侧','Input side')} title={t('选择输入侧，同侧多条线自动排开','Choose input side. Multiple inputs are spaced automatically.')}
          value={edge.toSide||''} onChange={e=>{
            const updated=inputSide(edge,e.target.value)
            change({...doc,edges:doc.edges.map(w=>w===edge?updated:w)})
            focus()
          }}>
          <option value="">{t('输入侧 · 自动','Input · Auto')}</option>
          <option value="left">{t('左侧输入','Left')}</option>
          <option value="right">{t('右侧输入','Right')}</option>
          <option value="top">{t('顶部输入','Top')}</option>
          <option value="bottom">{t('底部输入','Bottom')}</option>
        </select>}
        {edge&&<Tool label={t('反转方向','Reverse direction')} icon="flip" onClick={()=>{
          change({...doc,edges:doc.edges.map(e=>e===edge?reverseWire(e):e)})
        }}/>}
        <Tool label={node?t('删除节点','Delete node'):t('删除连线','Delete connection')} icon="trash" onClick={remove}/>
      </>}
    </div>}
    <div className="logic-footer">
      {inline?toolbar:<div className="lg-help">
        {versions&&<Tool label={t('本机版本与副本','Local versions & copies')} onClick={versions} icon="clock"/>}
        <span>{modeName} · {nodes.length} {t('个节点 ·',' nodes ·')} {doc.edges.length} {t('条连线',' connections')}</span>
        <span>{t('双击编辑 · 拖动 ＋ 连线','Double-click to edit · Drag + to connect')}</span>
      </div>}
      <div className="lg-panel lg-zoom">
        <Tool label={t('缩小','Zoom out')} icon="minus" onClick={()=>zoom(.8)}/>
        <Tool label={t('恢复 100%','Reset to 100%')} onClick={()=>zoom(1/k)}>{Math.round(k*100)}%</Tool>
        <Tool label={t('放大','Zoom in')} icon="plus" onClick={()=>zoom(1.25)}/>
        <Tool label={t('适应逻辑图','Fit diagram')} icon="fit" onClick={()=>fit()}/>
      </div>
    </div>
    {draft&&<LogicDialog mode={mode} draft={draft} occupied={!!doc.nodes.length} apply={apply} close={close}/>}
  </div>
}
