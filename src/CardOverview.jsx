import {t,useLanguage} from './i18n.js'
import {memo, useEffect, useLayoutEffect, useRef, useState} from 'react'
import {cardOverview, overviewLayout, smallTitle} from './boardOverview'
import {colorOf} from './canvas'
import Icon from './Icons'
import './CardOverview.css'

export const CardOverview = memo(function CardOverview({node, scale}) {
  useLanguage()
  // Skip body extraction when an explicit title is all the card can show.
  const heading = typeof node.moyuTitle === 'string' ? node.moyuTitle.trim() : ''
  const title = heading || cardOverview(node).title
  const {tier, titleLines, bodyLines} = overviewLayout(node.width, node.height, scale, title, !!node.moyuTask)
  const text = bodyLines ? cardOverview(node).text : ''
  const done = !!node.moyuTask?.completedAt
  const showTask = node.moyuTask && (tier === 'title' || tier === 'detail')
  return <div className="card-overview" data-tier={tier} data-done={done||undefined}
    role="group" aria-label={node.moyuTask ? (done ? t("已完成 · ", "Done · ") : t("待完成 · ", "To do · "))+title : title} style={{'--title-lines':titleLines,'--body-lines':bodyLines}}>
    {titleLines > 0 && <div className="overview-heading">
      {showTask && <span className="overview-task" aria-hidden="true">{done && <Icon name="check"/>}</span>}
      <strong>{tier === 'small' ? smallTitle(title,node.width*scale) : title}</strong>
    </div>}
    {text && <div className="overview-excerpt">{text}</div>}
  </div>
})

// One preview per viewport, outside the scaled world. No geometry reads during
// zoom/drag. The dwell timer only fires after the pointer rests on one card.
export function OverviewPeek({stage, byId, view}) {
  const [peek, setPeek] = useState(null)
  const tip = useRef(null)
  useEffect(() => {
    const surface = stage.current
    let timer
    function close() {
      clearTimeout(timer)
      setPeek(null)
    }
    function enter(event) {
      if (event.buttons || event.pointerType === 'touch') return
      const card = event.target.closest('.card[data-compact],.ic-card[data-overview]')
      if (!card || (event.relatedTarget instanceof Node && card.contains(event.relatedTarget))) return
      const node = byId.get(card.dataset.nodeId ?? card.dataset.card)
      if (!node) return
      close()
      timer = setTimeout(() => {
        if (card.isConnected) setPeek({node, card, view})
      }, event.type === 'focusin' ? 0 : 270)
    }
    const events = ['pointerout','pointerdown','pointercancel','wheel','focusout']
    for (const event of events) surface.addEventListener(event, close, {capture:true, passive:true})
    surface.addEventListener('pointerover', enter)
    surface.addEventListener('focusin', enter)
    window.addEventListener('blur', close)
    window.addEventListener('keydown', close, true)
    window.addEventListener('resize', close)
    return () => {
      clearTimeout(timer)
      for (const event of events) surface.removeEventListener(event, close, true)
      surface.removeEventListener('pointerover', enter)
      surface.removeEventListener('focusin', enter)
      window.removeEventListener('blur', close)
      window.removeEventListener('keydown', close, true)
      window.removeEventListener('resize', close)
    }
  }, [stage, byId, view])

  useLayoutEffect(() => {
    const el = tip.current
    if (!el) return
    const surface = stage.current
    const bounds = surface.getBoundingClientRect(), anchor = peek.card.getBoundingClientRect()
    const sx = surface.clientWidth/bounds.width, sy = surface.clientHeight/bounds.height
    const above = (anchor.top-bounds.top)*sy - el.offsetHeight - 10
    const below = (anchor.bottom-bounds.top)*sy + 10
    const centered = ((anchor.left+anchor.right)/2-bounds.left)*sx - el.offsetWidth/2
    el.style.left = Math.max(8, Math.min(centered, surface.clientWidth-el.offsetWidth-8))+'px'
    el.style.top = Math.max(8, Math.min(above >= 8 ? above : below, surface.clientHeight-el.offsetHeight-8))+'px'
  }, [peek, stage, view, byId])

  if (!peek || peek.view !== view || peek.node !== byId.get(peek.node.id)) return null
  const {title, text, kind} = cardOverview(peek.node)
  return <div role="tooltip" className="overview-peek" ref={tip} style={{'--tone':colorOf(peek.node.color)}}>
    <div className="overview-category">{kind}</div>
    <div className="overview-name">{title}</div>
    {text && <div className="overview-body">{text}</div>}
  </div>
}
