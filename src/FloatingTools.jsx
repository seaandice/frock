import {useEffect, useId, useRef, useState} from 'react'
import Icon from './Icons'
import './FloatingTools.css'

// Keep the commands mounted while folded. Keyboard shortcuts and the Mac
// window menu invoke the same buttons as a click on the toolbar.
export default function FloatingTools({label, icon = 'more', activeIcon, children}) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const trigger = useRef(null)
  const panel = useRef(null)

  function focusItem(direction) {
    const items = Array.from(panel.current.querySelectorAll('button:enabled')).filter(b => b.getClientRects().length)
    if (!items.length) return
    const index = items.indexOf(document.activeElement)
    const next = index < 0 ? (direction > 0 ? 0 : items.length - 1) : (index + direction + items.length) % items.length
    items[next].focus()
  }
  useEffect(() => {
    if (!open) return
    const outside = e => {
      if (!panel.current?.contains(e.target) && !trigger.current?.contains(e.target)) setOpen(false)
    }
    const dismiss = e => {
      if (e.key !== 'Escape' || e.isComposing || document.querySelector('dialog[open]')) return
      e.preventDefault()
      e.stopPropagation()
      if (panel.current?.contains(document.activeElement)) trigger.current?.focus()
      setOpen(false)
    }
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('focusin', outside, true)
    document.addEventListener('keydown', dismiss, true)
    return () => {
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('focusin', outside, true)
      document.removeEventListener('keydown', dismiss, true)
    }
  }, [open])
  function navigate(e) {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
    e.preventDefault()
    e.stopPropagation()
    if (!open) setOpen(true)
    const direction = e.key === 'ArrowUp' ? -1 : 1
    requestAnimationFrame(() => { if (panel.current && !panel.current.hidden) focusItem(direction) })
  }
  return <>
    <button type="button" className="tools-toggle" data-icon={activeIcon || icon} ref={trigger} aria-label={label} title={label} data-tip={label}
      aria-expanded={open} aria-controls={id} data-active={!!activeIcon} onKeyDown={navigate}
      onMouseDown={e => e.preventDefault()} onClick={() => setOpen(v => !v)}>
      <Icon name={activeIcon || icon} size={19}/>
    </button>
    <div className="tools-flyout" role="group" aria-label={label} ref={panel} id={id} hidden={!open}
      onKeyDown={navigate} onClick={e => {
        if (!e.target.closest('button:enabled')) return
        if (panel.current.contains(document.activeElement)) trigger.current.focus()
        setOpen(false)
      }}>
      {children}
    </div>
  </>
}
