const { contextBridge, ipcRenderer, webUtils } = require('electron')

if (location.pathname === '/project-name.html') {
  window.addEventListener('DOMContentLoaded', () => {
    const form = document.querySelector('form')
    const name = form.elements.projectName
    name.focus()
    name.select()
    form.addEventListener('submit', event => {
      event.preventDefault()
      if (name.value.trim()) ipcRenderer.send('frock:project-name', name.value.trim())
    })
    form.elements.cancel.addEventListener('click', () => ipcRenderer.send('frock:project-name', null))
    window.addEventListener('keydown', event => {
      if (event.key === 'Escape') ipcRenderer.send('frock:project-name', null)
    })
  })
} else {
  let receiveResult
  contextBridge.exposeInMainWorld('canvasInitial', ipcRenderer.sendSync('frock:initial'))
  contextBridge.exposeInMainWorld('frockDesktop', {
    postMessage: message => ipcRenderer.send('frock:action', message),
    onResult: callback => { receiveResult = callback },
  })
  function dispatch(detail) {
    receiveResult?.(detail)
  }
  ipcRenderer.on('frock:result', (_event, detail) => dispatch(detail))
  window.addEventListener('dragover', event => {
    if (event.dataTransfer.types.includes('Files')) event.preventDefault()
  }, true)
  window.addEventListener('drop', event => {
    const paths = Array.from(event.dataTransfer.files, file => webUtils.getPathForFile(file)).filter(Boolean)
    if (!paths.length) return
    event.preventDefault()
    event.stopImmediatePropagation()
    ipcRenderer.invoke('frock:file-uris', paths).then(uris => {
      dispatch({ action: 'fileDrop', x: event.clientX, y: event.clientY, uris })
    })
  }, true)
}
