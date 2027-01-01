// A file's view state is independent of its contents and revision.
const native = window.canvasInitial?.readingPositions
const cache = new Map(Object.entries(native || {}))
const pending = new Map()
function flush() {
  if (native && pending.size) {
    window.webkit.messageHandlers.canvas.postMessage(JSON.stringify({
      action: 'readingPositions', entries: Object.fromEntries(pending),
    }))
  }
  pending.clear()
}
let timer
for (const event of ['frock-prepare-close', 'pagehide', 'blur']) window.addEventListener(event, flush, true)

export function recall(path) {
  if (!path) return {}
  if (!native && !cache.has(path)) {
    try { cache.set(path, JSON.parse(localStorage.getItem('frock-view:' + path))) } catch { /* private browsing */ }
  }
  return cache.get(path) || {}
}

export function remember(path, patch) {
  if (!path) return
  const value = { ...recall(path), ...patch }
  cache.set(path, value)
  if (!native) {
    try { localStorage.setItem('frock-view:' + path, JSON.stringify(value)) } catch { /* unavailable */ }
    return
  }
  pending.set(path, value)
  if (!timer) timer = setTimeout(() => { timer = null; flush() }, 180)
}

// Restore only once the actual scrolling surface is mounted (including lazy views).
export function trackSurface(el, path, key) {
  if (!el || !path) return
  const saved = recall(path)[key]
  if (saved) {
    if (el.tagName === 'TEXTAREA') el.setSelectionRange(saved.start ?? 0, saved.end ?? 0)
    el.scrollTop = saved.top
    el.scrollLeft = saved.left
  }
  function record() {
    if (!el.isConnected || !el.clientHeight) return
    const value = { top: el.scrollTop, left: el.scrollLeft }
    if (el.tagName === 'TEXTAREA') Object.assign(value, { start: el.selectionStart, end: el.selectionEnd })
    remember(path, { [key]: value })
  }
  const events = ['scroll','input','select','keyup','pointerup']
  for (const name of events) el.addEventListener(name, record)
  return () => {
    for (const name of events) el.removeEventListener(name, record)
  }
}

// One deliberate wheel gesture per page. Ignore sideways gestures and pinch zoom.
export function pageWheel(state, event, page, count, busy, go) {
  if (event.ctrlKey || event.metaKey || !event.deltaY || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return
  event.preventDefault()
  event.stopPropagation()
  const now = performance.now()
  const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 600 : 1)
  const direction = Math.sign(delta)
  if (direction !== state.direction || now - state.last > 165) {
    state.total = 0
    state.fired = false
  }
  Object.assign(state, { direction, last: now })
  if (busy || state.fired) return
  state.total += Math.abs(delta)
  if (state.total < 38) return
  const next = page + direction
  state.fired = true
  if (next >= 1 && next <= count) go(next)
}

window.frockPrefs = { recall, remember }
export {flush as flushPositions}
