import {t} from '../i18n.js'
import { id } from '../canvas.js'

// The desktop webview is built with connect-src 'none', so every request goes
// through the local host instead of leaving the page directly.
const desktop = window.frockDesktop ?? window.webkit?.messageHandlers?.canvas
const timeout = 180000

export function nativeRequest(action, payload, signal) {
  return new Promise((resolve, reject) => {
    const requestId = id()
    const timer = setTimeout(() => stop(new Error(t('接口响应超时','Request timed out'))),timeout)
    const abort = () => stop(new DOMException(t('已停止','Stopped'),'AbortError'))
    function clear() {
      clearTimeout(timer)
      window.removeEventListener('canvas-result', receive)
      signal?.removeEventListener('abort', abort)
    }
    function stop(reason) {
      clear()
      if(window.frockNativeAI) {
        try { desktop.postMessage(JSON.stringify({action:'aiCancel',requestId})) }
        catch { /* The window has closed. */ }
      }
      reject(reason)
    }
    if(signal?.aborted) return abort()
    signal?.addEventListener('abort', abort, {once:true})
    function receive({ detail }) {
      if (detail?.action !== action || detail.requestId !== requestId) return
      clear()
      if (detail.error) reject(new Error(detail.error))
      else resolve(detail)
    }
    window.addEventListener('canvas-result', receive)
    try {
      desktop.postMessage(JSON.stringify({ action, requestId, ...payload }))
    } catch {
      clear()
      reject(new Error(t('无法与桌面服务通信','Unable to reach the desktop service')))
    }
  })
}

export async function blobToBase64(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let binary = ''
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000))
  }
  return btoa(binary)
}

function formData({ fields = {}, file }) {
  const form = new FormData()
  for (const [name, value] of Object.entries(fields)) form.append(name, value)
  const bytes = Uint8Array.from(atob(file.base64), character => character.charCodeAt(0))
  form.append('file', new Blob([bytes], { type: file.type }), file.name)
  return form
}

export async function httpRequest({ url, headers = {}, body }, signal) {
  if (desktop) {
    const result = await nativeRequest('aiFetch', { url, headers, body }, signal)
    return { status: result.status, text: result.body }
  }
  let response
  try {
    response = await fetch(url, {
      method: 'POST', signal, redirect:'error',
      headers,
      body: typeof body === 'string' ? body : formData(body.multipart),
    })
  } catch (error) {
    if(error.name==='AbortError') throw error
    throw new Error(t('无法连接接口，请检查接口地址和网络','Check the API URL and network connection'),{cause:error})
  }
  return { status: response.status, text: await response.text() }
}
