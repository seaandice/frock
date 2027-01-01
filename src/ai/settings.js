import {t} from '../i18n.js'
import {nativeRequest} from './transport.js'

export const nativeModels = !!window.frockNativeAI
const modelIDs = list => Array.isArray(list) ? [...new Set(list.filter(id=>typeof id==='string'&&id))] : []
const storageKey = 'moyu-ai-settings'

export const providerPresets = [
  {
    id: 'openai',
    get label(){return t('OpenAI 兼容接口（百炼 / DeepSeek / 硅基流动 / Ollama 等）','OpenAI compatible (Bailian, DeepSeek, SiliconFlow, Ollama, etc.)')},
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    model: 'qwen-plus',
    transcribeModel: 'whisper-1',
  },
  {
    id: 'anthropic',
    label: 'Anthropic Claude',
    baseUrl: 'https://api.anthropic.com/v1',
    model: 'claude-sonnet-4-5',
    transcribeModel: '',
  },
  {
    id: 'gemini',
    label: 'Google Gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    model: 'gemini-2.5-flash',
    transcribeModel: '',
  },
]

export const voiceChoices = [
  { id: 'auto', get label(){return t('自动（优先浏览器语音识别）','Automatic (prefer browser recognition)')} },
  { id: 'speech', get label(){return t('浏览器语音识别','Browser speech recognition')} },
  { id: 'record', get label(){return t('录音后上传转写','Record and upload for transcription')} },
]

export const defaultSettings = {
  provider: providerPresets[0].id,
  baseUrl: providerPresets[0].baseUrl,
  apiKey: '',
  model: providerPresets[0].model,
  transcribeBaseUrl: '',
  transcribeModel: providerPresets[0].transcribeModel,
  voice: voiceChoices[0].id,
}

const desktop = window.frockDesktop ?? window.webkit?.messageHandlers?.canvas

function text(value, fallback) {
  return typeof value === 'string' ? value.trim() : fallback
}

export function normalizeSettings(value) {
  const source = value && typeof value === 'object' ? value : {}
  return {
    models: modelIDs(source.models),
    favorites: modelIDs(source.favorites),
    hasKey: source.hasKey===true,
    clearKey: source.clearKey===true,
    services: Array.isArray(source.services) ? source.services : [],
    provider: providerPresets.some(preset => preset.id === source.provider) ? source.provider : defaultSettings.provider,
    voice: voiceChoices.some(choice => choice.id === source.voice) ? source.voice : defaultSettings.voice,
    baseUrl: text(source.baseUrl, defaultSettings.baseUrl),
    apiKey: typeof source.apiKey === 'string' ? source.apiKey.trim() : '',
    model: text(source.model, defaultSettings.model),
    transcribeBaseUrl: text(source.transcribeBaseUrl, ''),
    transcribeModel: text(source.transcribeModel, defaultSettings.transcribeModel),
  }
}

export function loadSettings() {
  if (desktop) return normalizeSettings(window.canvasInitial?.ai)
  try {
    return normalizeSettings(JSON.parse(localStorage.getItem(storageKey)))
  } catch {
    return normalizeSettings(null)
  }
}

function publish(value) {
  if(desktop) window.canvasInitial={...window.canvasInitial,ai:value}
  window.dispatchEvent(new Event('frock-ai-settings'))
}
if(nativeModels) window.addEventListener('frock-model-sync',e=>publish(e.detail))

export async function updateModel(action, settings, signal) {
  const value=normalizeSettings(settings)
  delete value.services
  return nativeRequest(action,{settings:value}, signal)
}

export async function saveSettings(settings) {
  let value = normalizeSettings(settings)
  if (nativeModels) {
    const result = await updateModel('aiSettings',value)
    value=normalizeSettings(result.settings)
  } else if (desktop) desktop.postMessage(JSON.stringify({ action: 'aiSettings', settings: value }))
  else localStorage.setItem(storageKey, JSON.stringify(value))
  publish(value)
  return value
}
