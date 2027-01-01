import {t} from '../i18n.js'
import { blobToBase64, httpRequest } from './transport.js'

function endpoint(baseUrl, path) {
  const base = (baseUrl || '').trim().replace(/\/+$/, '')
  if (!base) throw new Error(t('请先在设置里填写接口地址','Enter a service URL in Settings first'))
  return base.endsWith(path) ? base : base + path
}

function errorMessage(data, text) {
  const detail = data?.error
  if (typeof detail === 'string') return detail
  if (typeof detail?.message === 'string') return detail.message
  if (typeof data?.message === 'string') return data.message
  return (text || '').slice(0, 200) || t('未知错误','Unknown error')
}

function parseJson(text) {
  try {
    return text ? JSON.parse(text) : null
  } catch {
    return null
  }
}

async function send(request, signal) {
  const { status, text } = await httpRequest(request, signal)
  const data = parseJson(text)
  if (status < 200 || status >= 300) throw new Error(t('接口返回 ','HTTP ')+status+t('：',': ')+errorMessage(data, text))
  if (!data) throw new Error(t('接口返回的内容不是 JSON','The service did not return JSON'))
  return data
}

function requireValue(value, message) {
  if (!value) throw new Error(message)
}

async function openaiChat(settings, messages, signal) {
  requireValue(settings.model, t('请先在设置里填写模型名称','Enter a model name in Settings first'))
  const headers = { 'Content-Type': 'application/json' }
  if (settings.apiKey) headers.Authorization = `Bearer ${settings.apiKey}`
  const data = await send({
    url: endpoint(settings.baseUrl, '/chat/completions'),
    headers,
    body: JSON.stringify({ model: settings.model, messages, stream: false }),
  }, signal)
  const message = data.choices?.[0]?.message
  const content = typeof message?.content === 'string' ? message.content
    : Array.isArray(message?.content) ? message.content.map(part => part?.text ?? '').join('') : ''
  const reply = content || message?.reasoning_content || ''
  if (!reply.trim()) throw new Error(t('模型没有返回内容','The model returned no content'))
  return reply
}

async function anthropicChat(settings, messages, signal) {
  requireValue(settings.model, t('请先在设置里填写模型名称','Enter a model name in Settings first'))
  const system = messages.filter(message => message.role === 'system').map(message => message.content).join('\n\n')
  const turns = []
  for (const { role, content } of messages) {
    if (role === 'system') continue
    const last = turns.at(-1)
    if (last && last.role === role) last.content += `\n\n${content}`
    else turns.push({ role, content })
  }
  const headers = { 'content-type': 'application/json', 'anthropic-version': '2023-06-01' }
  if (settings.apiKey) headers['x-api-key'] = settings.apiKey
  const body = { model: settings.model, max_tokens: 4096, messages: turns }
  if (system) body.system = system
  const data = await send({ url: endpoint(settings.baseUrl, '/messages'), headers, body: JSON.stringify(body) }, signal)
  const reply = (data.content ?? []).filter(part => part?.type === 'text').map(part => part.text).join('')
  if (!reply.trim()) throw new Error(t('模型没有返回内容','The model returned no content'))
  return reply
}

async function geminiChat(settings, messages, signal) {
  requireValue(settings.model, t('请先在设置里填写模型名称','Enter a model name in Settings first'))
  const system = messages.filter(message => message.role === 'system').map(message => message.content).join('\n\n')
  const contents = messages.filter(message => message.role !== 'system').map(({ role, content }) => ({
    role: role === 'assistant' ? 'model' : 'user',
    parts: Array.isArray(content) ? content : [{ text: content }],
  }))
  const key = settings.apiKey ? `?key=${encodeURIComponent(settings.apiKey)}` : ''
  const body = { contents }
  if (system) body.systemInstruction = { parts: [{ text: system }] }
  const data = await send({
    url: `${endpoint(settings.baseUrl, '')}/models/${encodeURIComponent(settings.model)}:generateContent${key}`,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }, signal)
  const reply = (data.candidates?.[0]?.content?.parts ?? []).map(part => part?.text ?? '').join('')
  if (!reply.trim()) {
    throw new Error(data.promptFeedback?.blockReason ? t('模型拒绝了请求：','Model rejected request: ')+data.promptFeedback.blockReason : t('模型没有返回内容','The model returned no content'))
  }
  return reply
}

export function chat(settings, messages, {signal}={}) {
  if (settings.provider === 'anthropic') return anthropicChat(settings, messages, signal)
  if (settings.provider === 'gemini') return geminiChat(settings, messages, signal)
  return openaiChat(settings, messages, signal)
}

export async function transcribe(settings, blob) {
  if (blob.size > 12 * 1024 * 1024) throw new Error(t('录音超过 12 MB，请缩短说话时间','Recording exceeds 12 MB. Try a shorter message.'))
  requireValue(settings.transcribeModel, t('请先在设置里填写语音识别模型','Set a speech recognition model in Settings first'))
  const headers = {}
  if (settings.apiKey) headers.Authorization = `Bearer ${settings.apiKey}`
  const data = await send({
    url: endpoint(settings.transcribeBaseUrl || settings.baseUrl, '/audio/transcriptions'),
    headers,
    body: {
      multipart: {
        fields: { model: settings.transcribeModel },
        file: { name: 'speech.webm', type: blob.type || 'audio/webm', base64: await blobToBase64(blob) },
      },
    },
  })
  const text = typeof data.text === 'string' ? data.text : ''
  if (!text.trim()) throw new Error(t('没有识别出文字','No speech recognized'))
  return text
}
