import {t} from './i18n.js'
import {useSyncExternalStore} from 'react'
import {recall,remember,flushPositions} from './readingPosition.js'
import {commands,conflictsFor,defaults,fromEvent,keyLabel,menuIds,nativeKey,restoreOverrides,settingsChord,validateShortcut,withShortcut} from './shortcutKeys.js'

export {commands,fromEvent,keyLabel,validateShortcut}
const storage='@shortcuts'
const listeners=new Set()
const bridge=window.webkit?.messageHandlers?.canvas
const send=data=>bridge?.postMessage(JSON.stringify(data))
let recording=false
let active=restoreOverrides(recall(storage).overrides)
function subscribe(handler){
  listeners.add(handler)
  return ()=>listeners.delete(handler)
}
export const bindings=()=>active
export const useShortcuts=()=>useSyncExternalStore(subscribe,bindings)
export const hint=id=>keyLabel(active[id])
export const titleWithKey=(label,id)=>hint(id)?label+t('（',' (')+hint(id)+t('）',')'):label
export const getConflicts=(id,combo)=>conflictsFor(active,id,combo)
export const isRecording=()=>recording
export function setRecording(value){
  if(value===recording)return
  recording=value
  send({action:'shortcutRecording',active:value})
}
function announce(){
  for(const notify of listeners)notify()
  window.dispatchEvent(new Event('frock-shortcuts-updated'))
}
function updateMenu(overrides){
  const bindings=Object.fromEntries(menuIds.map(id=>[id,nativeKey(active[id])]))
  send({action:'shortcutMenu',bindings,overrides})
}
function commit(next){
  if(active===next)return
  active=next
  const overrides=Object.fromEntries(Object.entries(active).filter(([id,key])=>defaults[id]!==key))
  remember(storage,{overrides})
  flushPositions()
  updateMenu(overrides)
  announce()
}
export function setShortcut(id,combo){commit(withShortcut(active,id,combo))}
export function resetShortcuts(){commit({...defaults})}
window.frockShortcutLabel=hint
window.addEventListener('frock-settings-chord',()=>{
  if(!recording&&active.settings===settingsChord)window.dispatchEvent(new Event('frock-settings'))
})
window.addEventListener('frock-shortcuts-changed',e=>{
  active=restoreOverrides(e.detail)
  announce()
})
window.addEventListener('pagehide',()=>setRecording(false))
updateMenu()
