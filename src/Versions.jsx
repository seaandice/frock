import {t as loc,useLanguage} from './i18n.js'
import {useEffect,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import {requestWorkspace} from './workspaceBridge'
import Icon from './Icons'

// Restoring always creates a sibling. Even a stale preview cannot overwrite an open draft.
export default function Versions({desktop,path,root,draft,close}){
  const locale=useLanguage()
  const dialog=useRef(null)
  const [rows,setRows]=useState(null)
  const [index,select]=useState(0)
  const [version,show]=useState(null)
  const [notice,say]=useState('')
  const [working,lock]=useState(false)
  useEffect(()=>{
    const el=dialog.current
    el.showModal()
    let active=true
    requestWorkspace(desktop,'workspaceVersions',{path,root})
      .then(r=>{if(active)setRows(r.entries)})
      .catch(e=>{if(active)say(e.message)})
    return ()=>{active=false;el.close()}
  },[desktop,path,root])
  useEffect(()=>{
    if(!index)return
    let active=true
    requestWorkspace(desktop,'workspaceVersions',{path,root,index})
      .then(r=>{if(active)show({index,text:r.text})})
      .catch(e=>{if(active)say(e.message)})
    return ()=>{active=false}
  },[desktop,path,root,index])
  const text=index?(index===version?.index?version.text:null):draft
  const board=/\.canvas$/i.test(path)
  async function copy(){
    lock(true)
    try{
      const {name}=await requestWorkspace(desktop,'workspaceSaveCopy',index?{path,root,index}:{path,root,text})
      say(loc('已在同一目录创建 ','Created in the same folder ')+name)
    }catch(e){say(e.message)}finally{lock(false)}
  }
  function reasonLabel(reason){
    if(reason==='保存前')return loc('保存前','Before saving')
    if(reason==='冲突草稿')return loc('冲突草稿','Conflicting draft')
    return reason
  }
  function item(id,label,detail){
    return <button key={id} disabled={working} aria-pressed={id===index} onClick={()=>{select(id);say('')}}>
      <strong>{label}</strong><small>{detail}</small></button>
  }
  return createPortal(<dialog className="studio-history" ref={dialog} aria-label={loc("本机版本历史",'Local version history')} onKeyDown={e=>e.stopPropagation()}
    onCancel={e=>{e.preventDefault();if(!working)close()}}>
    <header><strong>{loc('本机版本 ·','Local history ·')} {path.split('/').pop()}</strong><button aria-label={loc("关闭历史",'Close history')} disabled={working} onClick={close}><Icon name="close" size={16}/></button></header>
    <div className="versions-grid"><aside>{item(0,loc('当前内容','Current version'),loc('包括未保存的修改','Includes unsaved changes'))}
      {rows?.map(row=>item(row.id,new Date(row.stamp).toLocaleString(locale,{hour12:false}),reasonLabel(row.reason)+' · '+(row.size/1024).toFixed(1)+' KB'))}
      {rows?.length===0&&<p>{loc('首次保存后，这里会列出上次的内容。','Previous versions appear here after you save.')}</p>}
    </aside><pre>{text===null?loc('正在读取…','Loading…'):text===''?loc('（空文档）','(Empty document)'):text}</pre></div>
    <footer><small role="status">{notice||(loc('最多 60 个版本，共用 160 MB。原','Up to 60 versions share 160 MB. The original ')+(board?loc('画布','canvas'):loc('文档','document'))+loc('保持不变。',' stays unchanged.'))}</small>
      <button className="studio-done" disabled={text===null||working} onClick={copy}>{working?loc('创建中…','Creating…'):loc('另存为副本','Save a copy')}</button></footer>
  </dialog>,document.body)
}
