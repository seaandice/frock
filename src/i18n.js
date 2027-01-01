import {useSyncExternalStore} from 'react'

// Only UI strings explicitly passed here are localized. Document content,
// path names, command identifiers and user-entered labels stay untouched.
let active='zh-CN'
const listeners=new Set()
export function language(){return active}
export function t(zh,en){return active==='en'?en:zh}
export function isLanguage(value){return value==='zh-CN'||value==='en'}
export function setLanguage(value){
  if(!isLanguage(value)||value===active)return
  active=value
  for(const notify of listeners)notify()
}
export function subscribeLanguage(listener){
  listeners.add(listener)
  return ()=>listeners.delete(listener)
}
export function useLanguage(){
  return useSyncExternalStore(subscribeLanguage,language,language)
}
