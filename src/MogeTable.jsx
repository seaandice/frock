import {t as loc,useLanguage} from './i18n.js'
import {selectRegion} from './regionSelect'
import {useRef,useState,useLayoutEffect} from 'react'
import {createPortal} from 'react-dom'
import {childLink,serialize,updateCell} from './mogeText'
import {verticalTableMove} from './tableNavigation.js'
import DocumentEmbed from './DocumentEmbed'
import {requestWorkspace} from './workspaceBridge'

import Icon from './Icons'
import {CellMenu} from './CellMenu'

export default function MogeTable({block,owner,images,desktop,replace,remove,openChild,render,readOnly,onExit}){
  useLanguage()
  const [menu,setMenu]=useState(null)
  const [inline,setInline]=useState(null)
  const field=useRef(null),composing=useRef(false)
  useLayoutEffect(()=>{
    if(!field.current)return
    field.current.focus({preventScroll:true})
    const pos=inline.pos??field.current.value.length
    field.current.setSelectionRange(pos,pos)
    field.current.scrollIntoView({block:'nearest',inline:'nearest'})
  },[inline])
  useLayoutEffect(()=>{
    if(!field.current)return
    const el=field.current
    el.style.height='0px'
    el.style.height=el.scrollHeight+'px'
  })
  const [action,setAction]=useState(null)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const dialog=useRef(null), file=useRef(null)
  const {rows,align}=block
  useLayoutEffect(()=>{
    if(!action)return
    dialog.current.showModal()
    dialog.current.querySelector('input[type=text]')?.select()
  },[action])
  function choose(kind,title){
    setInline(null)
    if(kind==='open')return openChild(menu.child.path)
    if(kind.startsWith('row-')||kind.startsWith('column-'))return change(kind,menu)
    setError('');setAction({...menu,kind,title})
  }
  async function change(kind,cell={},value=''){
    if(readOnly||busy)return
    setError('')
    const data=rows.map(row=>row.slice()),formats=align.slice()
    const {r,c,child}=cell
    let target,marker=''
    try{
      if(kind==='row'||kind.startsWith('row-')){
        const at=kind==='row'?data.length:r+Number(kind==='row-after')
        data.splice(at,0,Array(formats.length).fill(''))
      }
      if(kind==='column'||kind.startsWith('column-')){
        const at=kind==='column'?formats.length:c+Number(kind==='column-after')
        formats.splice(at,0,null)
        data.forEach((row,i)=>row.splice(at,0,i?'':loc('列 ','Column ')+formats.length))
      }
      if(kind==='remove-row')data.splice(r,1)
      if(kind==='remove-column'){formats.splice(c,1);data.forEach(row=>row.splice(c,1))}
      if(kind==='edit')data[r][c]=value.trim().replace(/[\r\n]+/g,' ')
      if(kind==='detach')data[r][c]=child.name.replace(/([*_[\]])/g,'\\$1')
      if(kind==='create'||kind==='import'){
        setBusy(true)
        const source=file.current?.files[0]
        if(kind==='import'&&(!source||source.size>4194304))throw Error(loc('请选择 4 MB 以内的 Markdown 文件','Choose a Markdown file up to 4 MB'))
        const text=kind==='import'?new TextDecoder('utf-8',{fatal:true}).decode(await source.arrayBuffer()):data[r][c]
        const name=kind==='import'?source.name.replace(/\.markdown$/i,'.md'):value
        const table=block.id||data.flat().map(v=>childLink(v,owner)).find(Boolean)?.table
        const saved=await requestWorkspace(desktop,'workspaceCreateCell',{path:owner,table,name,text})
        data[r][c]='['+saved.name.replace(/([\\*_`[\]])/g,'\\$1')+']('+saved.href+')'
        target=childLink(data[r][c],owner)
        if(!block.id&&target)marker='<!-- moge:table='+target.table.slice(6)+' -->\n\n'
      }
      setAction(null)
      const changed=['edit','detach','create','import'].includes(kind)?updateCell(block,r,c,data[r][c]):null
      replace(marker+(changed??serialize(data,formats)),target?.path)
    }catch(e){setError(e.message)}finally{setBusy(false)}
  }
  function startInline(cell,e){
    let pos=cell.value.length
    const range=e.type==='click'&&document.caretRangeFromPoint?.(e.clientX,e.clientY)
    if(range&&e.currentTarget.contains(range.startContainer)){
      const r=document.createRange()
      r.selectNodeContents(e.currentTarget)
      r.setEnd(range.startContainer,range.startOffset)
      let j=0
      for(const ch of r.toString()){
        const n=cell.value.indexOf(ch,j)
        if(n>=0)j=n+ch.length
      }
      pos=j
    }
    setInline({...cell,pos})
  }
  function navigate(e,cell){
    if(readOnly||busy||composing.current||e.nativeEvent.isComposing||e.nativeEvent.keyCode===229||e.defaultPrevented)return
    const editing=e.target===field.current
    if(!editing&&e.target!==e.currentTarget)return
    if(!editing&&getSelection()?.toString())return
    const move=verticalTableMove(e.nativeEvent,cell.r,rows.length,editing?field.current:null)
    if(move){
      if(move.exit&&!onExit)return
      e.preventDefault()
      e.stopPropagation()
      if(move.exit){
        if(onExit(move.exit)!==false)setInline(null)
      }else if(move.row&&childLink(rows[move.row][cell.c],owner)){
        // A linked cell is a preview. Focus it without editing its Markdown URL.
        const next=e.currentTarget.closest('table').rows[move.row].cells[cell.c]
        next.focus({preventScroll:true})
        next.scrollIntoView({block:'nearest',inline:'nearest'})
      }else setInline({r:move.row,c:cell.c,pos:move.row>cell.r?0:undefined})
      return
    }
    if(e.altKey||e.metaKey||e.ctrlKey)return
    if(!editing){
      if(!cell.child&&e.key==='Enter'){e.preventDefault();startInline(cell,e)}
      return
    }
    if(e.key==='Escape'){
      e.preventDefault()
      setInline(null)
      return
    }
    if(!['Enter','Tab'].includes(e.key))return
    e.preventDefault()
    const width=align.length
    const step=(e.key==='Tab'?1:width)*(e.shiftKey?-1:1)
    let at=cell.r*width+cell.c+step
    while(at>=0&&at<rows.length*width){
      const r=Math.floor(at/width),c=at%width
      if(!childLink(rows[r][c],owner)){setInline({r,c});return}
      at+=step
    }
    if(at>=rows.length*width){
      change('row')
      setInline({r:rows.length,c:e.key==='Tab'?0:cell.c})
    }else setInline(null)
  }
  function row(values,r){
    const Tag=r?'td':'th'
    return <tr key={r}>{values.map((v,c)=>{
      const child=r?childLink(v,owner):null
      const cell={r,c,child,value:v}
      const expanded=menu?.r===r&&menu.c===c
      return <Tag key={c} className="moge-cell" style={{textAlign:align[c]||'left'}} tabIndex={0}
        onContextMenu={e=>{
          if(readOnly||busy||e.defaultPrevented||e.target.closest('textarea,input,select'))return
          e.preventDefault();e.stopPropagation()
          setMenu({...cell,anchor:e.currentTarget.querySelector('.moge-dots'),x:e.clientX,y:e.clientY})
        }}
        onMouseDown={e=>{
          if(e.button!==1||readOnly)return
          e.preventDefault();e.stopPropagation()
          setMenu({...cell,x:e.clientX,y:e.clientY})
        }} onAuxClick={e=>{if(e.button===1)e.preventDefault()}}
        onClick={e=>{if(e.button===0&&!child&&!readOnly&&!e.target.closest('a,button,textarea')&&!getSelection()?.toString())startInline(cell,e)}}
        onKeyDown={e=>navigate(e,cell)}>
        {!readOnly&&<button type="button" className="moge-dots" aria-label={loc('第','Row ')+(r+1)+loc('行第',', column ')+(c+1)+loc('列操作',' actions')} title={loc("单元格操作",'Cell actions')}
          aria-expanded={expanded} onClick={e=>{
            e.stopPropagation()
            const anchor=e.currentTarget,rect=anchor.getBoundingClientRect()
            setMenu(expanded?null:{...cell,anchor,x:rect.left,y:rect.bottom+5})
          }}><Icon name="more" size={15}/></button>}
        {inline?.r===r&&inline.c===c?<textarea ref={field} key={r+'-'+c} className="inline-cell-input"
          rows={1} aria-label={loc("编辑当前单元格",'Edit current cell')} spellCheck={false} defaultValue={v} readOnly={readOnly}
          onCompositionStart={()=>{composing.current=true}} onCompositionEnd={()=>{composing.current=false}}
          onBlur={()=>{composing.current=false;setInline(prev=>prev?.r===r&&prev.c===c?null:prev)}}
          onChange={e=>change('edit',cell,e.target.value)}/>:child?<div className="cell-preview"><DocumentEmbed images={images} cell path={child.path} desktop={desktop} openDocument={openChild}/></div>:render(v)}
      </Tag>
    })}</tr>
  }
  return <section className="table-block">
    <div className="table-tools"><span className="table-label"><svg className="icon" viewBox="0 0 16 16" fill="none" stroke="currentColor"><rect x="1" y="2" width="14" height="12" rx="2"/><path d="M1 6h14M1 10h14M6 6v8M10 6v8"/></svg>{loc('表格','Table')}</span>
      <div className="table-actions">
        {!readOnly&&onExit&&<button type="button" className="table-button table-exit" disabled={busy}
          title={loc('在表格下方写正文','Write below the table')+' · ⌘Enter / Ctrl+Enter'}
          onMouseDown={e=>e.preventDefault()} onClick={e=>{
            e.stopPropagation()
            if(!composing.current&&e.detail<=1&&onExit(1)!==false)setInline(null)
          }}>{loc('下方写正文','Write below')} ↵</button>}
        <button className="table-button" onMouseDown={e=>e.preventDefault()} onClick={e=>selectRegion(e.currentTarget.closest('.table-block').querySelector('.table-scroll'))}>{loc('全选表格','Select table')}</button>{['row','column'].map((kind,i)=><button key={kind} disabled={readOnly} className="table-button" title={i?loc('添加列','Add column'):loc('添加行','Add row')} onClick={()=>change(kind)}>＋ {i?loc('列','Column'):loc('行','Row')}</button>)}</div>
      {!readOnly&&remove&&<button type="button" className="table-button table-remove" disabled={busy}
        title={loc('删除整张表格','Delete table')} aria-label={loc('删除整张表格','Delete table')}
        onMouseDown={e=>{e.preventDefault();e.stopPropagation()}}
        onClick={e=>{
          e.stopPropagation()
          if(busy||composing.current||e.detail>1)return
          if(!remove())return setError(loc('表格已发生变化，请重新尝试。','The table changed. Please try again.'))
          setMenu(null);setInline(null);setError('')
        }}><Icon name="trash" size={15}/></button>}
    </div>
    <div className="table-scroll" tabIndex={-1}><table><thead>{row(rows[0],0)}</thead><tbody>{rows.slice(1).map((v,i)=>row(v,i+1))}</tbody></table></div>
    {error&&!action&&<p role="alert">{error}</p>}
    {menu&&<CellMenu menu={menu} rows={rows.length} columns={align.length} choose={choose} close={()=>setMenu(null)}/>}
    {action&&createPortal(<dialog className="moge-dialog" ref={dialog} onCancel={e=>{e.preventDefault();if(!busy)setAction(null)}}>
      <form onSubmit={e=>{e.preventDefault();change(action.kind,action,e.currentTarget.elements.content?.value)}}>
        <h2>{action.title}</h2>
        {action.kind==='edit'?<label>{loc('单元格内容','Cell content')}<textarea name="content" rows="4" autoFocus defaultValue={action.value}/></label>:
          action.kind==='create'?<label>{loc('文件名','File name')}<input name="content" type="text" autoFocus required maxLength={120} placeholder={loc("例如 访谈笔记.md",'e.g. Interview notes.md')}/></label>:
          action.kind==='import'?<label>{loc('选择文件','Choose file')}<input ref={file} required type="file" accept=".md,.markdown"/>{loc('导入副本将替换当前单元格内容。','The imported copy will replace this cell.')}</label>:
          <p>{loc('确认','Confirm ')}{action.title}{loc('？已保存的子文档会保留在原目录。','? Saved subdocuments will remain in their original folder.')}</p>}
        {error&&<p role="alert">{error}</p>}
        <footer><button type="button" disabled={busy} onClick={()=>setAction(null)}>{loc('取消','Cancel')}</button><button disabled={busy}>{action.kind==='edit'?loc('应用','Apply'):loc('确定','OK')}</button></footer>
      </form></dialog>,document.body)}
  </section>
}
