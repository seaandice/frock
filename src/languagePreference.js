import {language,isLanguage,setLanguage,subscribeLanguage} from './i18n.js'

// The Mac app stores a single preference across project windows. The browser
// build uses a separate key so resetting appearance never resets the language.
const storageKey='frock:language'
const bridge=window.webkit?.messageHandlers?.canvas
const initial=window.canvasInitial?.interfaceLanguage
const native=bridge&&isLanguage(initial)
if(native){
  setLanguage(initial)
  window.addEventListener('frock-language-sync',event=>setLanguage(event.detail))
}else{
  try{setLanguage(localStorage.getItem(storageKey))}catch{/* Private window. */}
  window.addEventListener('storage',event=>{
    if(event.key===storageKey)setLanguage(event.newValue??'zh-CN')
  })
}

function publish(){
  document.documentElement.lang=language()
  window.dispatchEvent(new CustomEvent('frock-language-changed',{detail:language()}))
}
subscribeLanguage(publish)
publish()

export function chooseLanguage(code){
  if(!isLanguage(code)||code===language())return
  setLanguage(code)
  if(native)bridge.postMessage(JSON.stringify({action:'interfaceLanguage',code}))
  else try{localStorage.setItem(storageKey,code)}catch{/* Keep this session usable. */}
}
