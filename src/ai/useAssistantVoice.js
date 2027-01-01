import {t} from '../i18n.js'
import {useEffect,useRef,useState} from 'react'
import {speechSupport,startRecording,startSpeech} from './speech'
import {transcribe} from './providers'

export default function useAssistantVoice(open, settings, input, setInput, setError) {
  const capture = useRef(null)
  const [listening,setListening] = useState('')
  function release() {
    const last = capture.current
    capture.current = null
    if (last?.stop) Promise.resolve(last.stop()).catch(()=>{})
  }
  // A hidden microphone must never keep recording or start an upload.
  useEffect(()=>{
    if (!open) return
    window.addEventListener('pagehide',release)
    return ()=>{
      window.removeEventListener('pagehide',release)
      release()
      setListening('')
    }
  },[open])

  async function toggle() {
    const last = capture.current
    if (last) {
      if (listening === 'speech') return last.stop()
      if (listening !== 'record') return
      setListening('transcribe')
      try {
        const blob = await last.stop()
        if (capture.current !== last) return
        const text = await transcribe(settings,blob)
        if (capture.current === last) setInput(input+text)
      } catch (failure) {
        if (capture.current === last) setError(failure.message)
      } finally {
        if (capture.current === last) { capture.current=null; setListening('') }
      }
      return
    }
    const support = speechSupport()
    const ticket = {}
    capture.current=ticket
    setError('')
    try {
      if (settings.voice==='speech' || (settings.voice==='auto' && support.speech)) {
        if (!support.speech) throw new Error(t('当前环境无法识别语音，可在模型设置中改为录音转写。','Speech recognition is unavailable here. Select recording and transcription in AI Models.'))
        ticket.stop = startSpeech({
          onText:text=>{ if (capture.current===ticket) setInput(input+text) },
          onError:message=>{ if (capture.current===ticket) setError(message) },
          onEnd:()=>{ if (capture.current===ticket) { capture.current=null; setListening('') } },
        }).stop
        setListening('speech')
      } else {
        if (!support.recorder) throw new Error(t('当前环境无法录音，请使用文字输入。','Recording unavailable. Use text input.'))
        setListening('starting')
        const recorder = await startRecording()
        if (capture.current!==ticket) { await recorder.stop(); return }
        ticket.stop=recorder.stop
        setListening('record')
      }
    } catch (error) {
      if (capture.current===ticket) {
        capture.current=null
        setListening('')
        setError(error.message || t('无法启动语音输入。','Unable to start voice input.'))
      }
    }
  }
  return {listening,toggle}
}

