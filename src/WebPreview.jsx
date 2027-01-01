import {t as loc,useLanguage} from './i18n.js'
import { useEffect, useRef, useState } from 'react'
import Icon from './Icons'
import { isBilibiliVideo, isYouTubeVideo } from './webLinks'

const previews = new Map()

function requestPreview(url, desktop) {
  if (!desktop) return Promise.resolve(null)
  if (previews.has(url)) return previews.get(url)
  const request = new Promise(resolve => {
    function finish(value) {
      clearTimeout(timeout)
      window.removeEventListener('canvas-result', receive)
      resolve(value)
    }
    function receive({ detail }) {
      if (detail.action === 'previewLink' && detail.url === url) finish(detail.preview)
    }
    const timeout = setTimeout(() => finish(null), 18000)
    window.addEventListener('canvas-result', receive)
    try {
      desktop.postMessage(JSON.stringify({ action: 'previewLink', url }))
    } catch {
      finish(null)
    }
  })
  if (previews.size >= 64) previews.delete(previews.keys().next().value)
  previews.set(url, request)
  request.then(value => {
    if (!value && previews.get(url) === request) previews.delete(url)
  })
  return request
}

function videoDuration(seconds) {
  if (!Number.isInteger(seconds) || seconds <= 0) return ''
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor(seconds / 60) % 60
  const remainder = String(seconds % 60).padStart(2, '0')
  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${remainder}` : `${minutes}:${remainder}`
}

export default function WebPreview({ url, caption, display, desktop, openLink }) {
  useLanguage()
  const [preview, setPreview] = useState(null)
  const [imageFailed, setImageFailed] = useState(false)
  const element = useRef(null)
  const host = new URL(url).hostname.replace(/^www\./i, '')
  const bilibili = isBilibiliVideo(url)
  const youtube = isYouTubeVideo(url)
  const video = bilibili || youtube || preview?.kind === 'video'
  const title = preview?.title || caption || (bilibili ? loc('B 站视频','Bilibili video') : youtube ? loc('YouTube 视频','YouTube video') : video ? loc('打开视频','Open video') : loc('打开网页','Open web page'))
  const site = preview?.site || (bilibili ? loc('哔哩哔哩','Bilibili') : youtube ? 'YouTube' : host)
  const duration = videoDuration(preview?.duration)
  const linkOnly = display === 'link'
  const largeCover = display === 'cover' || (display !== 'compact' && !linkOnly && video)
  const hasImage = preview?.image && !imageFailed

  useEffect(() => {
    if (!desktop || linkOnly) return
    let active = true
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return
      observer.disconnect()
      requestPreview(url, desktop).then(value => {
        if (active) setPreview(value)
      })
    })
    observer.observe(element.current)
    return () => {
      active = false
      observer.disconnect()
    }
  }, [url, desktop, linkOnly])

  return <button type="button" className={`web-preview${largeCover ? ' web-preview-video' : ''}${linkOnly ? ' web-preview-link' : ''}`} ref={element} title={url}
    aria-label={`${video ? loc('打开视频','Open video') : loc('打开网页','Open web page')}：${title}`}
    onPointerDown={event => event.stopPropagation()} onClick={() => openLink(url)}>
    {!linkOnly && <span className="web-preview-cover">
      {hasImage && <img alt="" src={preview.image} onError={() => setImageFailed(true)} />}
      {video && largeCover ? <>
        <span className="web-preview-play"><Icon name="play" size={22} /></span>
        {duration && <span className="web-preview-duration">{duration}</span>}
      </> : !hasImage && <Icon name={video ? 'play' : 'globe'} size={20} />}
    </span>}
    <span className="web-preview-text">
      {linkOnly ? <span className="web-preview-title">{caption || url}</span> : video ? <>
        <span className="web-preview-title" title={title}>{title}</span>
        <span className="web-preview-site">{[site, preview?.author].filter(Boolean).join(' · ')}{!largeCover && duration && ` · ${duration}`}</span>
      </> : <>
        <span className="web-preview-site">{site}</span>
        <span className="web-preview-title">{title}</span>
        {preview?.description && <span className="web-preview-description" title={preview.description}>{preview.description}</span>}
      </>}
    </span>
    <Icon name="external" size={13} />
  </button>
}
