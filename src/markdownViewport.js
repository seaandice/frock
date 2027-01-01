// The WebKit selection, ProseMirror and the autosave UI can all request a
// scroll during the same edit. Keep a single position until the user navigates.
export function markdownViewport(view, typewriter) {
  const field = view.dom
  const surface = field.closest('.markdown-workspace')
  if (!surface) return
  let anchor = null, frame, expiry
  const events = new AbortController()
  const listen = (el, name, handler) => el.addEventListener(name, handler, {
    capture: true, passive: true, signal: events.signal,
  })

  function release() {
    anchor = null
    clearTimeout(expiry)
    cancelAnimationFrame(frame)
  }

  function settle() {
    if (!anchor) return
    if (view.isDestroyed || typewriter() || !view.hasFocus() || !surface.clientHeight) return release()
    const box = surface.getBoundingClientRect()
    // Preserve the document's screen coordinate, including any toolbar reflow.
    let wanted = anchor.scroll + box.top - anchor.top
    const caret = view.coordsAtPos(view.state.selection.head)
    if (caret.bottom > caret.top && !view.composing) {
      const y = surface.scrollTop - wanted
      const above = caret.top + y - box.top
      const below = caret.bottom + y - box.bottom
      // Only move when the insertion point actually leaves the visible area.
      if (above < -1) wanted += above - 6
      else if (below > 1) wanted += below + 6
    }
    wanted = Math.round(Math.max(0,Math.min(wanted,surface.scrollHeight-surface.clientHeight)))
    if (Math.abs(surface.scrollTop-wanted) >= 1) surface.scrollTop = wanted
    anchor.scroll = wanted
    anchor.top = box.top
  }

  function queue() {
    if (!anchor) return
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(settle)
  }

  function begin(event) {
    if (event.target !== field || typewriter() || !view.editable) return
    if (!anchor) anchor = {scroll:surface.scrollTop,top:surface.getBoundingClientRect().top}
    clearTimeout(expiry)
    expiry = setTimeout(release,1200)
    queue()
  }
  for (const name of ['beforeinput','compositionstart','compositionupdate','compositionend']) listen(field,name,begin)
  listen(field,'keydown',event=>{
    if (event.isComposing) return
    if (event.metaKey || event.ctrlKey || event.altKey) return release()
    if (event.key.length===1 || ['Backspace','Delete','Enter'].includes(event.key)) begin(event)
    else if (event.key !== 'Shift') release()
  })
  listen(field,'input',queue)
  listen(field,'blur',release)
  for (const name of ['pointerdown','wheel','touchstart','gesturestart']) listen(window,name,release)
  listen(window,'resize',release)
  listen(surface,'scroll',event=>{
    if (event.target===surface && anchor) settle()
  })
  const observer = new ResizeObserver(queue)
  observer.observe(surface)
  observer.observe(field)
  return {
    handleScroll() {
      if (!anchor || typewriter()) return false
      queue()
      return true
    },
    update:queue,
    destroy() {
      release()
      observer.disconnect()
      events.abort()
    },
  }
}
