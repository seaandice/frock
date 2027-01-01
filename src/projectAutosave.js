// The desktop service resolves the relative path again and checks both the
// absolute path and the revision before writing. Never infer a different root.
export function projectPath(root,absolute) {
  if(!root||!absolute)return null
  const windows=root.includes('\\')
  const normalize=value=>windows?value.replaceAll('\\','/'):value
  const base=normalize(root).replace(/\/$/,'')+'/'
  const path=normalize(absolute)
  if(!path.startsWith(base)||!/\.canvas$/i.test(path))return null
  const relative=path.slice(base.length)
  if(relative.split('/').some(p=>!p||p==='.'||p==='..'))return null
  return relative
}

export function projectRequest({root,file,board}) {
  const raw=JSON.stringify(board.doc,null,2)+'\n'
  if(file){
    const path=projectPath(root,file.path)
    if(!path||!file.revision)return null
    return {root,path,absolute:file.path,revision:file.revision,raw}
  }
  if(!root)return null
  const title=board.title.trim().replace(/[\\/:*?"<>|\p{Cc}]/gu,'_').replace(/^\.+/,'')||'frock'
  return {root,name:title+(board.doc.moyuDiagram==='logic'?'.logic.canvas':'.canvas'),raw}
}

// All callers (idle timer, switching, Cmd-S, quitting) share a single drain.
// Re-read the live snapshot after each acknowledgement. An edit or undo made
// during the write must use the NEW revision, never replace the live content.
export function projectWriter(current,write) {
  let running
  async function drain(force) {
    for(;;){
      const state=current()
      if(!state?.enabled||!state.dirty||state.recovered&&!force)return true
      if(state.error&&!force)return false
      const sameTarget=()=>{
        const live=current()
        return live?.session===state.session&&live.root===state.root&&live.file===state.file
      }
      try {
        const payload=projectRequest(state)
        if(!payload)throw new Error(state.invalid)
        const result=await write(payload)
        if(!sameTarget())return false
        if(!result?.file?.revision||!result.filename||
          (state.file?result.file.path!==state.file.path:
            projectPath(state.root,result.file.path)!==result.filename))throw new Error(state.invalid)
        state.saved(result)
      } catch(error) {
        if(sameTarget())state.failed(error.message||state.invalid)
        return false
      }
      force=false
    }
  }
  return function flush(force=false) {
    if(running)return running
    const state=current()
    if(!state?.enabled||!state.dirty||state.recovered&&!force)return null
    if(state.error&&!force)return Promise.resolve(false)
    state.saving(true)
    running=drain(force).finally(()=>{
      running=null
      state.saving(false)
    })
    return running
  }
}
