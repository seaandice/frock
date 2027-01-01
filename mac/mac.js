// Keep Mac-only controls outside React's managed children.
const install = new MutationObserver(() => {
  const brand = document.querySelector('.topbar .brand')
  if (!brand) return
  install.disconnect()
  const button = document.createElement('button')
  button.className = 'mac-sidebar'
  button.innerHTML = '<svg width="19" height="17" viewBox="0 0 20 18" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="1" y="2" width="18" height="14" rx="3"/><path d="M7 2v14M3 6h2M3 9h2M3 12h2"/></svg>'
  function label() {
    const hidden=document.documentElement.classList.contains('mac-hidden')
    const shortcut=window.frockShortcutLabel?.('toggleSidebar')
    button.title=document.documentElement.lang==='en'
      ? (hidden?'Show sidebar':'Hide sidebar')+(shortcut?' ('+shortcut+')':'')
      : (hidden?'展开':'收起')+'侧边栏'+(shortcut?'（'+shortcut+'）':'')
    button.setAttribute('aria-label',button.title)
  }
  window.addEventListener('frock-shortcuts-updated',label)
  window.addEventListener('frock-language-changed',label)
  function update(hidden) {
    window.frockPrefs?.remember('@ui',{hidden})
    document.documentElement.classList.toggle('mac-hidden',hidden)
    label()
    button.setAttribute('aria-expanded',String(!hidden))
  }
  const prefs = window.frockPrefs?.recall('@ui') || {}
  if (prefs.width) document.documentElement.style.setProperty('--custom-sidebar',prefs.width+'px')
  update(!!prefs.hidden)
  button.onclick = () => update(button.getAttribute('aria-expanded') === 'true')
  brand.after(button)
})
install.observe(document,{childList:true,subtree:true})

// Keep text fields on the system undo stack and route Edit menu actions to the focused board.
window.addEventListener('studio-history-key',event=>{
  const target=document.activeElement
  if(event.defaultPrevented||!target||target.matches('input,select,textarea,[contenteditable=true]')||
     document.querySelector('dialog[open]'))return
  if(!target.closest('.stage,.ic-board')&&document.querySelector('.folder-document'))return
  const key=new KeyboardEvent('keydown',{key:'z',code:'KeyZ',metaKey:true,shiftKey:event.detail==='redo',bubbles:true,cancelable:true})
  Object.defineProperty(key,'frockCommand',{value:true})
  if(!target.dispatchEvent(key))event.preventDefault()
})

// A paste is bound to the editor that claimed the original native command.
// This bridge has no clipboard-reading method. Only Swift supplies the pixels.
const notePastes=new Map()
window.frockCancelPaste=token=>{
  clearTimeout(notePastes.get(token)?.timeout)
  notePastes.delete(token)
}
window.frockBeginPaste=token=>{
  const target=document.activeElement
  if(!target?.closest('.markdown-workspace'))return false
  const detail={}
  target.dispatchEvent(new CustomEvent('frock-image-target',{bubbles:true,detail}))
  if(!detail.receive)return false
  const timeout=setTimeout(()=>window.frockCancelPaste(token),30000)
  notePastes.set(token,{receive:detail.receive,timeout})
  return true
}
window.frockFinishPaste=(token,payload)=>{
  const paste=notePastes.get(token)
  window.frockCancelPaste(token)
  paste?.receive(payload)
}
