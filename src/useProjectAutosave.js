import {useCallback,useEffect,useLayoutEffect,useRef,useState} from 'react'
import {flushSync} from 'react-dom'
import {t} from './i18n.js'
import {projectPath,projectWriter} from './projectAutosave.js'
import {requestWorkspace} from './workspaceBridge.js'

export function useProjectAutosave({desktop,root,file,board,dirty,session,busy,delay,onSaved}) {
  const [saving,setSaving]=useState(false)
  const [failure,setFailure]=useState(null)
  const enabled=Boolean(desktop&&root&&!session.detached&&(!file||projectPath(root,file.path)))
  const recovered=board===session.recovered
  const error=enabled&&dirty&&failure?.session===session?failure.message:''
  const current=useRef(null)
  const writer=useRef(null)
  const flush=useCallback((force=false)=>{
    writer.current??=projectWriter(()=>current.current,
      payload=>requestWorkspace(desktop,'workspaceSaveProjectCanvas',payload))
    return writer.current(force)
  },[desktop])

  useLayoutEffect(()=>{
    current.current={root,file,board,dirty,session,enabled,recovered,error,saving:setSaving,
      invalid:t('画布位置或版本无法确认，请另存副本。','Cannot verify this canvas location or revision. Save a copy.'),
      saved:result=>flushSync(()=>{
        setFailure(null)
        onSaved(board,result)
      }),
      failed:message=>setFailure({session,message}),
    }
    return ()=>{current.current=null}
  },[root,file,board,dirty,session,enabled,recovered,error,onSaved])

  useEffect(()=>{
    if(!enabled||!dirty||busy||saving||error||recovered)return
    const timer=setTimeout(flush,delay)
    const immediate=()=>flush()
    window.addEventListener('blur',immediate)
    return ()=>{
      clearTimeout(timer)
      window.removeEventListener('blur',immediate)
    }
  },[board,enabled,dirty,busy,saving,error,recovered,delay,flush])

  return {enabled,recovered,saving,error,flush}
}
