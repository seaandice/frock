import {useCallback,useEffect,useLayoutEffect,useRef,useState} from 'react'
import {id} from './canvas.js'
import {t} from './i18n.js'
import {canvasMarks,markPoint,projectMark,stretchMark,updateMark} from './canvasMarks.js'
import {questionArrow} from './questionArrow.js'
import {markStyle,applyMarkStyle} from './markStyle.js'
import MarkToolbar from './MarkToolbar.jsx'
import './CanvasQuickMarks.css'

const controls='button,input,select,.controls,.ic-tools,.ic-label,.finder-panel,.context-menu,.action-menu,.diagram-ai-button'
const markControls='.canvas-mark-hint,.mark-toolbar'
const cardInputs='.ic-card textarea,.frame-input,.card-text-fallback'
function stop(e){e.preventDefault();e.stopPropagation()}
function anchor(kind,{x,y}){
  return {kind,x1:x,y1:y,x2:x,y2:y}
}
function Mark({line,view,selected=false,draft=false}){
  const coords=projectMark(line,view)
  const {x1,y1,x2,y2}=coords
  const {stroke,dashed,direction}=markStyle(line)
  const arrow=line.kind==='question'?questionArrow({x:x1,y:y1},{x:x2,y:y2},{direction}):null
  const dash=dashed?'6 5':undefined
  function endpoint(name,x,y,tip,otherTip){
    if(!selected&&(!otherTip||tip))return null
    return <circle cx={x} cy={y} r={selected?5:3} data-endpoint={name}
      fill={tip?'none':'var(--surface)'} strokeOpacity={tip?0.55:1}/>
  }
  return <g data-canvas-mark={draft?undefined:line.id} data-mark-draft={draft||undefined}
    data-kind={line.kind} className={selected?'is-selected':''} color={stroke} stroke="currentColor">
    {arrow?<>
      {!draft&&<path d={arrow.path} className="canvas-mark-hit"/>}
      <path d={arrow.path} className="canvas-mark-line" strokeDasharray={dash}/>
      {arrow.head&&<path d={arrow.head} className="canvas-mark-tip" data-tip="end"/>}
      {arrow.tailHead&&<path d={arrow.tailHead} className="canvas-mark-tip" data-tip="start"/>}
    </>:<>
      {!draft&&<line {...coords} className="canvas-mark-hit"/>}
      <line {...coords} className="canvas-mark-line" strokeDasharray={dash}/>
    </>}
    {draft&&arrow&&!arrow.path?<circle cx={x1} cy={y1} r={3} fill="var(--surface)"/>:
      endpoint('start',x1,y1,arrow?.tailHead,arrow?.head)}
    {endpoint('end',x2,y2,arrow?.head,arrow?.tailHead)}
  </g>
}

// A completed arrow is one edit. Its first click and preview stay out of history.
export default function CanvasQuickMarks({stage,view,doc,blocked,passive,onActivate,onChange}){
  const options=useRef(null)
  const active=useRef(null)
  const [tool,render]=useState(null)
  const marks=canvasMarks(doc)
  // History and style edits replace the document. Rebind a selection to
  // the new snapshot, but never carry an in-progress drag across edits.
  if(tool&&(blocked||tool.doc!==doc)){
    const selected=!blocked&&tool.selected&&marks.find(m=>m.id===tool.selected.id&&m.kind===tool.selected.kind)
    render(selected?{doc,selected}:null)
  }
  const show=useCallback(next=>{
    active.current=next
    render(next)
  },[])
  const close=useCallback(()=>{
    show(null)
    options.current.el?.focus({preventScroll:true})
  },[show])
  const remove=useCallback(()=>{
    const {doc,onChange}=options.current
    const line=active.current?.selected
    close()
    if(line)onChange(updateMark(doc,line,null))
  },[close])
  const changeStyle=useCallback(patch=>{
    const {doc,onChange,blocked}=options.current
    const current=active.current
    if(blocked||!current?.selected||current.doc!==doc)return
    const next=applyMarkStyle(current.selected,patch)
    if(next!==current.selected)onChange(updateMark(doc,current.selected,next))
  },[])
  useLayoutEffect(()=>{
    options.current={el:stage.current,view,doc,blocked,passive,onActivate,onChange}
    active.current=tool
  })
  useEffect(()=>{
    const el=stage.current
    const controller=new AbortController()
    const opts={capture:true,signal:controller.signal}
    const inside=target=>target?.closest?.('.board-surface,.ic-stage')===el&&
      !el.closest('[inert]')&&!target.closest(controls)&&(!target.matches('textarea')||target.matches(cardInputs))
    const at=p=>document.elementFromPoint(p.clientX,p.clientY)
    const point=p=>markPoint(el,options.current.view,p)
    function activate(){
      el.dataset.pointerFocus='true'
      el.focus({preventScroll:true})
      options.current.onActivate()
    }
    function begin(e){
      const {doc,blocked}=options.current
      const kind=e.detail
      if(e.defaultPrevented||blocked||!['question','underline'].includes(kind))return
      const mouse=e.pointer
      if(!inside(mouse?at(mouse):document.activeElement))return
      e.preventDefault()
      if(active.current?.kind===kind)return show(null)
      activate()
      show({doc,kind})
    }
    function down(e){
      const current=active.current
      if(current&&el.contains(e.target)&&e.target.closest(markControls))return
      const {doc,blocked,passive}=options.current
      if(blocked||e.button!==0||e.ctrlKey||!inside(e.target)){
        if(current)show(null)
        return
      }
      if(current?.kind){
        stop(e)
        if(current.pointer!=null)return
        // Pin each click on press. The second release confirms that exact point.
        const finishing=current.kind==='question'&&!!current.line
        const line=finishing?stretchMark(current.line,point(e)):anchor(current.kind,point(e))
        show({...current,line,finishing,pointer:e.pointerId})
        return
      }
      const hit=e.target.closest('[data-canvas-mark]')
      if(!hit||passive){
        if(current)show(null)
        return
      }
      const line=canvasMarks(doc).find(m=>m.id===hit.dataset.canvasMark)
      if(!line)return
      stop(e)
      activate()
      const endpoint=e.target.dataset.endpoint
      if(current?.selected===line&&endpoint){
        show({doc,kind:line.kind,original:line,line,endpoint,pointer:e.pointerId})
      }else show({doc,selected:line})
    }
    function move(e){
      const current=active.current
      if(!current?.line||current.finishing||current.pointer!=null&&e.pointerId!==current.pointer)return
      show({...current,line:stretchMark(current.line,point(e),current.endpoint)})
    }
    function up(e){
      const current=active.current
      if(!current?.line||current.pointer!==e.pointerId||e.button!==0)return
      stop(e)
      if(!inside(at(e)))return show(null)
      const {view,onChange,doc}=options.current
      const line=current.finishing?current.line:stretchMark(current.line,point(e),current.endpoint)
      const old=current.original
      const tooShort=Math.hypot(line.x1-line.x2,line.y1-line.y2)*view.k<3
      if(!old&&current.kind==='question'&&(!current.finishing||tooShort)){
        show({doc,kind:current.kind,line})
        return
      }
      show(old?{doc,selected:old}:null)
      if(tooShort)return
      if(old&&line.x1===old.x1&&line.x2===old.x2&&line.y1===old.y1&&line.y2===old.y2)return
      onChange(updateMark(doc,old,old?line:{id:id(),...line}))
    }
    function key(e){
      if(!active.current||e.isComposing||e.target!==el)return
      if(e.key==='Escape'){stop(e);show(null);return}
      if(e.metaKey||e.ctrlKey||['Meta','Control','Shift','Alt'].includes(e.key))return
      if(active.current.selected&&['Backspace','Delete'].includes(e.key)){
        stop(e)
        remove()
      }else show(null)
    }
    function cancel(){if(active.current)show(null)}
    function blur(e){
      if(e.target===window)cancel()
      else if(e.target===el&&!e.relatedTarget?.closest?.(markControls))cancel()
    }
    document.addEventListener('frock-quick-mark',begin,opts)
    for(const [name,listener] of Object.entries({pointerdown:down,pointermove:move,pointerup:up,
      pointercancel:cancel,keydown:key,blur})){
      window.addEventListener(name,listener,opts)
    }
    return ()=>controller.abort()
  },[stage,show,remove])
  const current=!blocked&&tool?.doc===doc?tool:null
  const selected=current?.selected
  const drawing=!!current?.kind
  if(!current&&!marks.length)return null
  return <>
    <svg className="canvas-quick-marks" aria-hidden="true" data-drawing={drawing||undefined}
      data-passive={blocked||passive||undefined} onDoubleClick={stop} onClick={stop}>
      {marks.map((line,i)=>line!==current?.original&&
        <Mark key={i} line={line} view={view} selected={selected===line}/>)}
      {current?.line&&<Mark line={current.line} view={view} draft/>}
    </svg>
    {selected&&<MarkToolbar item={selected} onChange={changeStyle} onRemove={remove} onClose={close}/>}
    {drawing&&<div className="canvas-mark-hint controls" role="status"
      onPointerDown={stop} onDoubleClick={stop}>
      {current.original?t('拖动端点调整','Drag an endpoint to adjust'):
        current.kind==='underline'?t('批注下划线 · 在文字下方拖动','Drag below the text to underline'):
          current.line?t('问题连线 · 点击终点','Question line · Click the end point'):
            t('问题连线 · 点击起点','Question line · Click the start point')}
      <button type="button" onClick={close}>
        {t('取消 Esc','Cancel Esc')}
      </button>
    </div>}
  </>
}
