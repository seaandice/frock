import {t as loc,useLanguage} from './i18n.js'
import {QuickTable} from './QuickTable'
import {newTable} from './newTable'
import {useLayoutEffect,useRef,useState} from 'react'
import {requestWorkspace} from './workspaceBridge'
import {CellMenu} from './CellMenu'
import './CellDocument.css'

export function CellDialog({entry,close}){
  if(entry.menu)return <CellMenu {...entry} close={close}/>
  return <CellForm entry={entry} close={close}/>
}

function CellForm({entry,close}){
  useLanguage()
  const dialog=useRef(null)
  const importing=entry.kind==='import'
  const template=loc('| 项目 | 说明 |\n| --- | --- |\n| 示例 | 在这里填写内容 |\n| 第二项 |  |\n',
    '| Item | Description |\n| --- | --- |\n| Example | Enter text here |\n| Second item |  |\n')
  const [name,setName]=useState(entry.kind?loc('单元格','Cell'):loc('子表格','Subtable'))
  const [body,setBody]=useState(importing?'':entry.kind==='create'?entry.content:
    entry.content?entry.content+'\n\n'+template:template)
  const [loaded,setLoaded]=useState(false)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  useLayoutEffect(()=>{dialog.current.showModal()},[])
  async function save(){
    setBusy(true)
    try{
      if(entry.confirm)entry.confirm()
      else if(entry.linked)entry.apply(null)
      else{
        entry.check()
        const result=await requestWorkspace(entry.desktop,'workspaceCreateCell',{
          path:entry.owner,table:entry.table,name,text:body
        })
        entry.apply(result)
      }
      close()
    }catch(e){setError(e.message);setBusy(false)}
  }
  return <dialog ref={dialog} className="table-export cell-dialog" onCancel={e=>{e.preventDefault();if(!busy)close()}}>
    <h2>{entry.title||loc('单元格文档','Cell document')}</h2>
    {entry.confirm?<p>{loc('确认','Confirm ')}{entry.title}{loc('？已保存的子文档会保留在原目录。','? Saved subdocuments will remain in their original folder.')}</p>:
      entry.linked?<><p>{entry.linked.path}</p><small>{loc('解除关联会清空此单元格，保留原文件。','Unlinking clears this cell and keeps the original file.')}</small></>:<>
      <label>{loc('文件名','File name')}<input value={name} onChange={e=>setName(e.target.value)} disabled={busy}/></label>
      <div className="cell-options">
        <button disabled={busy} onClick={()=>setBody(entry.content)}>{loc('仅转换原文','Convert text only')}</button>
        <QuickTable label={loc("添加表格",'Add table')} disabled={busy} insert={(r,c)=>setBody(v=>{
          const original=entry.content?entry.content+'\n\n'+template:template
          const base=(v===original?entry.content:v).trimEnd()
          return (base?base+'\n\n':'')+newTable(r,c)
        })}/>
        <button disabled={busy} onClick={()=>dialog.current.querySelector('[type=file]').click()}>{importing?loc('选择 Markdown 文件','Choose Markdown file'):loc('导入 Markdown','Import Markdown')}</button>
        <input hidden type="file" accept=".md,.markdown" onChange={async e=>{
          const file=e.target.files[0]
          if(!file)return
          setLoaded(false)
          setBusy(true)
          try{
            if(file.size>4194304)throw Error(loc('文件超过 4 MB','File exceeds 4 MB'))
            const text=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer())
            setBody((!importing&&entry.content?entry.content+'\n\n':'')+text)
            setName(file.name.replace(/\.md$|\.markdown$/i,''))
            setLoaded(true)
            setError('')
          }catch{setError(loc('请选择 4 MB 以内的 UTF-8 Markdown 文件。','Choose a UTF-8 Markdown file up to 4 MB.'))}finally{setBusy(false)}
        }}/>
      </div>
      <textarea aria-label={loc("子文档 Markdown",'Subdocument Markdown')} value={body} disabled={busy} onChange={e=>setBody(e.target.value)}/>
      <small>{importing?loc('导入的副本将替换当前单元格内容。','The imported copy will replace this cell. '):''}{loc('保存到主文档旁的 .cells 文件夹。点击单元格里的文件名即可分栏编辑。','Saved in the .cells folder next to the parent document. Click the file name in the cell to edit it in a split pane.')}</small>
    </>}
    {error&&<p role="alert">{error}</p>}
    <footer><button disabled={busy} onClick={close}>{loc('取消','Cancel')}</button>
      <button disabled={busy||!name.trim()||(importing&&!loaded)} onClick={save}>
        {entry.confirm?loc('确认删除','Confirm deletion'):entry.linked?loc('解除关联','Unlink'):busy?loc('处理中…','Working…'):loc('保存并嵌入','Save and embed')}</button></footer>
  </dialog>
}
