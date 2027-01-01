import {t} from './i18n.js'
let nextRequest = 0

export function requestWorkspace(desktop, action, payload = {}) {
  return new Promise((resolve, reject) => {
    const requestId = ++nextRequest
    function finish(callback, value) {
      clearTimeout(timeout)
      window.removeEventListener('canvas-result', receive)
      callback(value)
    }
    function receive({ detail }) {
      if (detail.requestId !== requestId || detail.action !== action) return
      if (detail.error) finish(reject, new Error(detail.error))
      else finish(resolve, detail)
    }
    const timeout = action === 'workspaceImport' ? undefined :
      setTimeout(() => finish(reject, new Error(t("文件操作超时", "File operation timed out"))), action === 'workspacePhotoInbox' ? 180000 : 60000)
    window.addEventListener('canvas-result', receive)
    try {
      desktop.postMessage(JSON.stringify({ action, requestId, ...payload }))
    } catch {
      finish(reject, new Error(t("无法连接桌面文件服务", "Cannot reach the desktop file service")))
    }
  })
}
