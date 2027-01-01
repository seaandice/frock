import {t as loc,useLanguage} from './i18n.js'
import {useRef,useState} from 'react'
import './QuickTable.css'

export function QuickTable({insert,prepare,disabled,label=loc('插入表格','Insert table'),title=loc('插入表格','Insert table')}){
  useLanguage()
  const popup=useRef(null)
  const [rows,setRows]=useState(3)
  const [cols,setCols]=useState(3)
  const [hover,setHover]=useState(null)
  const [r,c]=hover||[rows,cols]
  function create(a,b){
    popup.current.close()
    insert(Number(a),Number(b))
  }
  return <>
    <button type="button" className="quick-table-btn" title={title} aria-label={loc("插入表格",'Insert table')} disabled={disabled} onMouseDown={e=>e.preventDefault()}
      onClick={()=>{prepare?.();setHover(null);popup.current.showModal()}}>
      <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" aria-hidden="true">
        <rect x="1" y="2" width="14" height="12" rx="2"/><path d="M1 6h14M1 10h14M6 6v8M10 6v8"/>
      </svg><span>{label}</span>
    </button>
    <dialog className="quick-table" ref={popup} onKeyDown={e=>e.stopPropagation()}
      onClick={e=>{if(e.target===popup.current)popup.current.close()}}>
      <section>
        <header><strong>{loc('插入表格','Insert table')}</strong><output>{loc(r+' 行 × '+c+' 列', r+' rows × '+c+(+c===1?' column':' columns'))}</output></header>
        <div className="quick-grid" onPointerLeave={()=>setHover(null)}>
          {Array.from({length:10},(_,i)=><span key={"head"+i} aria-hidden="true" data-lit={i<c}/> )}
          {Array.from({length:80},(_,i)=>{
            const y=Math.floor(i/10)+2,x=i%10+1
            return <button key={i} type="button" tabIndex={-1} aria-label={loc(y+' 行 '+x+' 列',y+' rows, '+x+(x===1?' column':' columns'))}
              data-lit={y<=r&&x<=c} onPointerEnter={()=>setHover([y,x])} onClick={()=>create(y,x)}/>
          })}
        </div>
        <small>{loc('行数包含 1 行表头，点击网格直接插入','Includes a header row. Click the grid to insert.')}</small>
        <form onSubmit={e=>{e.preventDefault();create(rows,cols)}}>
          <label>{loc('行','Row')}<input type="number" required min="2" max="100" value={rows} onChange={e=>setRows(e.target.value)}/></label>
          <label>{loc('列','Column')}<input type="number" required min="1" max="20" value={cols} onChange={e=>setCols(e.target.value)}/></label>
          <button type="button" onClick={()=>popup.current.close()}>{loc('取消','Cancel')}</button>
          <button type="submit">{loc('插入','Insert')}</button>
        </form>
      </section>
    </dialog>
  </>
}
