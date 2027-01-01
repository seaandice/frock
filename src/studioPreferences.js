import {useSyncExternalStore} from 'react'
import {recall,remember} from './readingPosition'

export const defaults = {
  simpleTools:true, size:17, line:1.85, width:860, face:'sans', paper:'system', indent:2, fontCode:14,
  pairs:true, autoList:true, autoFence:true, instant:true, saveDelay:450, snap:true,
  wheel:'pan', speed:1, boardPattern:'dots', reduceMotion:false, overview:57,
}
const listeners=new Set()
let preferences={...defaults,...recall('@studio'),boardPattern:recall('@ui').boardPattern||'dots'}
export const settings=()=>preferences
function subscribe(fn){listeners.add(fn);return ()=>listeners.delete(fn)}
export function useSettings(){return useSyncExternalStore(subscribe,settings)}
export function configure(patch){
  preferences={...preferences,...patch}
  remember('@studio',preferences)
  if(patch.boardPattern)remember('@ui',{boardPattern:patch.boardPattern})
  for(const notify of listeners)notify()
}
