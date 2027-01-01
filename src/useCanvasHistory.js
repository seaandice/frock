import {useEffect,useEffectEvent} from 'react'

// macOS handles the menu shortcut before the web view receives a keydown.
// Only the focused canvas owns it. Inputs and Markdown keep their own undo.
export function useCanvasHistory(stage,history){
  const apply=useEffectEvent(back=>history(back))
  useEffect(()=>{
    const native=e=>{
      const el=stage.current,active=document.activeElement
      if(!el||e.defaultPrevented)return
      if(active!==el&&!(active?.parentElement===el&&active.matches('.logic-editor,.diagram-ai-button')))return
      e.preventDefault()
      apply(e.detail!=='redo')
    }
    window.addEventListener('studio-history-key',native)
    return ()=>window.removeEventListener('studio-history-key',native)
  },[stage])
}
