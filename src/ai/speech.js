import {t} from '../i18n.js'
const Recognition = window.SpeechRecognition ?? window.webkitSpeechRecognition

export function speechSupport() {
  return {
    speech: Boolean(Recognition),
    recorder: Boolean(navigator.mediaDevices?.getUserMedia && window.MediaRecorder),
  }
}

export function startSpeech({ onText, onError, onEnd }) {
  const recognition = new Recognition()
  recognition.lang = 'zh-CN'
  recognition.continuous = true
  recognition.interimResults = true
  recognition.onresult = event => {
    let text = ''
    for (let index = 0; index < event.results.length; index++) text += event.results[index][0].transcript
    onText(text)
  }
  recognition.onerror = event => {
    if (event.error === 'not-allowed') onError(t('麦克风权限被拒绝','Microphone permission denied'))
    else if (event.error === 'no-speech') onError(t('没有听到声音','No sound detected'))
    else onError(t('语音识别出错：','Speech recognition error: ')+event.error)
  }
  recognition.onend = () => onEnd()
  recognition.start()
  return { stop: () => recognition.stop() }
}

export async function startRecording() {
  let stream
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true })
  } catch (error) {
    if (error?.name === 'NotAllowedError') throw new Error(t('麦克风权限被拒绝','Microphone permission denied'), { cause: error })
    if (error?.name === 'NotFoundError') throw new Error(t('没有找到麦克风','Microphone not found'), { cause: error })
    throw new Error(t('无法使用麦克风','Microphone unavailable'), { cause: error })
  }
  const chunks = []
  const recorder = new MediaRecorder(stream)
  recorder.ondataavailable = event => {
    if (event.data.size) chunks.push(event.data)
  }
  const finished = new Promise(resolve => {
    recorder.onstop = () => {
      stream.getTracks().forEach(track => track.stop())
      resolve(new Blob(chunks, { type: recorder.mimeType || 'audio/webm' }))
    }
  })
  recorder.start()
  let stopped = false
  return {
    stop: () => {
      if (stopped) return finished
      stopped = true
      recorder.stop()
      return finished
    },
  }
}
