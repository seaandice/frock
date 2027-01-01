import {t} from './i18n.js'
import {parseCanvas} from './canvas.js'
import {logicMode} from './logicModel.js'
import {requestWorkspace} from './workspaceBridge.js'

const sessions = new Map()

// Only refresh clean references to the same canvas. A Save As may otherwise
// replace a board with a diagram while the old editor is still mounted.
export function refreshInlineCanvas(file,doc) {
  if(typeof file?.path!=='string'||!file.path.trim()||file.path.includes('\0')||
    typeof file.revision!=='string'||!file.revision.trim())return
  const s=sessions.get(file.path)
  if(!s||s.file.path!==file.path||s.dirty||s.saving||s.error||s.copy)return
  if(!Array.isArray(doc?.nodes)||!Array.isArray(doc.edges)||
    s.doc.moyuDiagram!==doc.moyuDiagram||
    (doc.moyuDiagram==='logic'&&logicMode(s.doc)!==logicMode(doc)))return
  s.doc=doc
  s.file=file
  s.past=[]
  s.future=[]
  s.notify()
}
export function flushCanvases() {
  const jobs = [...sessions.values()].filter(s=>s.dirty).map(s=>s.flush())
  return jobs.length ? Promise.all(jobs).then(results=>results.every(Boolean)) : null
}

export function attachCanvas({file,raw},desktop,path,listener) {
  let s = sessions.get(file.path)
  if (!s) {
    const listeners = new Set()
    let timer, pending
    s = {file,doc:parseCanvas(raw),past:[],future:[],listeners,
      notify() {
        for (const update of listeners) update()
        if (!listeners.size && !s.dirty) sessions.delete(file.path)
      },
      change(doc,history=true,typing=false) {
        if (history) {
          s.past = [...s.past.slice(-49),s.doc]
          s.future = []
        }
        if (s.copy) {
          s.copy = null
          s.error = t("原文件有修改，请将新改动另存副本", "The original file changed. Save your changes as a copy.")
        }
        s.doc = doc
        s.dirty = true
        s.notify()
        clearTimeout(timer)
        if (!s.error) {
          if (typing) timer = setTimeout(()=>s.flush(),350)
          else s.flush()
        }
      },
      async flush(copy=false) {
        clearTimeout(timer)
        if (pending) {
          const ok=await pending
          return ok&&s.dirty?s.flush(copy):ok
        }
        if (!s.dirty) return true
        const snapshot = s.doc
        s.error = ''
        s.saving = true
        s.notify()
        pending = requestWorkspace(desktop,'workspaceSaveInlineCanvas',{
          path, absolute:file.path, revision:s.file.revision, raw:JSON.stringify(snapshot,null,2),copy,
        }).then(result=>{
          if (copy) {
            s.copy = snapshot === s.doc ? result.filename : null
            s.error = t("已另存为 ", "Saved as ")+result.filename+(s.copy?'':t("，请另存后续更改", ". Save further changes as a copy."))
          } else s.file = result.file
          s.dirty = snapshot !== s.doc
          return true
        }).catch(e=>{s.error=e.message;return false})
        const ok = await pending
        pending = null
        s.saving = false
        s.notify()
        if (ok && s.dirty && !copy) return s.flush()
        return ok
      },
    }
    sessions.set(file.path,s)
  }
  s.listeners.add(listener)
  return s
}
