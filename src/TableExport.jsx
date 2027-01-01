import {t as loc,useLanguage} from './i18n.js'
import Icon from './Icons'
import {useRef,useState} from 'react'
import {requestWorkspace} from './workspaceBridge'
import {tablesIn,tableFiles,number} from './tableFiles'

export default function TableExport({desktop,active,disabled,beside,selectedCell}) {
  useLanguage()
  const dialog=useRef(null)
  const [tables,setTables]=useState([])
  const [index,choose]=useState(0)
  const [mode,setMode]=useState('whole')
  const [row,setRow]=useState(0),[col,setCol]=useState(0)
  const [pending,setPending]=useState(false),[result,setResult]=useState(null)
  const table=tables[index]
  function show(){
    const list=tablesIn(active.text)
    const pane=dialog.current.closest('.folder-document')
    const visible=[...pane.querySelectorAll('.ProseMirror[data-md-editor] table,.moge .table-scroll>table')]
      .filter(el=>!el.closest('.ic-board,.drag-preview,.markdown-embedded-document-body,.katex'))
    const cell=selectedCell.current
    const chosen=visible.indexOf(cell?.closest("table"))
    const i=chosen>=0?chosen:visible.findIndex(el=>el.getBoundingClientRect().bottom>pane.getBoundingClientRect().top+80)
    setTables(list);choose(list[i]?i:0);const r=chosen>=0?cell.parentElement.rowIndex:0
    const values=list[i]?.rows[r]
    setRow(values?r:0);setCol(values?.[cell?.cellIndex]!=null?cell.cellIndex:0);setMode('whole');setResult(null)
    dialog.current.showModal()
  }
  async function write(){
    const files=tableFiles(tables,index,mode,row,col)
    if(!files.length) return setResult({error:loc('没有可导出的数据行。','No data rows to export.')})
    setPending(true)
    try{
      setResult(await requestWorkspace(desktop,'workspaceExportTables',{path:active.path,revision:active.revision,files}))
    }catch(e){setResult({error:e.message})}finally{setPending(false)}
  }
  return <>
    <button disabled={disabled} onClick={show} title={loc("将表格另存为 Markdown 文件",'Save table as Markdown')}><Icon name="save" size={16}/>{loc('导出表格','Export table')}</button>
    <dialog className="table-export" ref={dialog} onCancel={e=>{if(pending)e.preventDefault()}}>
      <h2>{loc('导出为 Markdown','Export as Markdown')}</h2>
      {result?.newPath?<><strong>{loc('已归档','Archived')} {result.count} {loc('个文件',result.count===1?'file':'files')}</strong><p>{loc('首个文件位于','First file')} {result.newPath}</p></>:table?<>
        <label>{loc('导出方式','Export')}<select value={mode} onChange={e=>setMode(e.target.value)}>
          <option value="whole">{loc('当前整表','Current table')}</option><option value="all">{loc('文中全部表格','All tables')}</option>
          <option value="cell">{loc('指定单元格','Selected cell')}</option><option value="rows">{loc('每个数据行一个文件','One file per data row')}</option>
          <option value="cells">{loc('每个非空数据格一个文件','One file per nonempty data cell')}</option>
        </select></label>
        {mode!=='all'&&<label>{loc('选择表格','Table')}<select value={index} onChange={e=>{choose(+e.target.value);setRow(0);setCol(0)}}>
          {tables.map((t,i)=><option key={i} value={i}>{number(i+1)} · {t.rows[0].join(' / ').slice(0,45)}</option>)}
        </select></label>}
        {mode==='cell'&&<>
          <label>{loc('行','Row')}<select value={row} onChange={e=>{setRow(+e.target.value);setCol(0)}}>{table.rows.map((r,i)=><option key={i} value={i}>{i+1} · {r.join(' / ').slice(0,40)}</option>)}</select></label>
          <label>{loc('列','Column')}<select value={col} onChange={e=>setCol(+e.target.value)}>{table.rows[row].map((v,i)=><option key={i} value={i}>{i+1} · {v.slice(0,40)}</option>)}</select></label>
        </>}
        <p>{loc('项目 / 表格渲染 /','Project / 表格渲染 /')} {active.path} / 表格 {mode==='all'?loc('编号','number'):number(index+1)} /</p>
        <small>{loc('相同内容复用原文件，内容变化时另存新版本。','Unchanged files are reused. Changes are saved as a new version.')}</small>
      </>:<p>{loc('没有找到 Markdown 表格。请检查表头下方是否有分隔行。','No Markdown tables found. Check for a separator row below the headers.')}</p>}
      {result?.error&&<p role="alert">{result.error}</p>}
      <footer><button disabled={pending} onClick={()=>dialog.current.close()}>{loc('关闭','Close')}</button>
        {result?.newPath?<button onClick={()=>{dialog.current.close();beside({path:result.newPath,name:result.newPath.split('/').at(-1),kind:'markdown'})}}>{loc('在另一栏打开首个文件','Open first file in other pane')}</button>:
          table&&<button disabled={pending} onClick={write}>{pending?loc('导出中…','Exporting…'):loc('确认导出','Export')}</button>}</footer>
    </dialog>
  </>
}
