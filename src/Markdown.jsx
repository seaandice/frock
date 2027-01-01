import { createElement } from 'react'
import { webUrl } from './webLinks'

function inline(text, openLink) {
  const pattern = /`([^`]+)`|\[([^\]]+)\]\((https?:\/\/[^\s)]+|www\.[^\s)]+)\)|\*\*([^*]+)\*\*|__([^_]+)__|\*([^*]+)\*|_([^_]+)_|~~([^~]+)~~|(?<!=)==([^=\n]+)==(?!=)/gi
  const parts = []
  let start = 0
  for (const match of text.matchAll(pattern)) {
    const [raw, code, label, href, bold, boldAlt, italic, italicAlt, strike] = match
    const key = match.index
    const url = webUrl(href)
    parts.push(text.slice(start, key))
    if (code) parts.push(<code key={key}>{code}</code>)
    else if (url) parts.push(<button key={key} className="markdown-link" type="button" title={url}
      onPointerDown={event => event.stopPropagation()} onClick={() => openLink(url)}>{label}</button>)
    else if (bold || boldAlt) parts.push(<strong key={key}>{bold || boldAlt}</strong>)
    else if (italic || italicAlt) parts.push(<em key={key}>{italic || italicAlt}</em>)
    else if (strike) parts.push(<del key={key}>{strike}</del>)
    else if (match[9]?.trim()) parts.push(<mark key={key}>{match[9]}</mark>)
    else parts.push(raw)
    start = key + raw.length
  }
  parts.push(text.slice(start))
  return parts
}

const bullet = /^\s*[-+*]\s+(.+)$/
const numbered = /^\s*(\d+)\.\s+(.+)$/

export default function Markdown({ text, openLink }) {
  const lines = text.split('\n')
  const blocks = []
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index]
    const key = index
    const heading = /^(#{1,6})\s+(.+)$/.exec(line)
    if (/^\s*```/.test(line)) {
      const code = []
      while (++index < lines.length && !/^\s*```\s*$/.test(lines[index])) code.push(lines[index])
      blocks.push(<pre key={key}><code>{code.join('\n')}</code></pre>)
    } else if (heading) {
      blocks.push(createElement(`h${heading[1].length}`, { key }, inline(heading[2], openLink)))
    } else if (/^>\s?/.test(line)) {
      const quote = []
      while (index < lines.length && /^>/.test(lines[index])) {
        quote.push(<div key={index}>{inline(lines[index].replace(/^>\s?/, ''), openLink)}</div>)
        index++
      }
      index--
      blocks.push(<blockquote key={key}>{quote}</blockquote>)
    } else if (bullet.test(line) || numbered.test(line)) {
      const ordered = numbered.exec(line)
      const pattern = ordered ? numbered : bullet
      const items = []
      for (let item = pattern.exec(lines[index]); item; item = pattern.exec(lines[++index] || '')) {
        const value = item.at(-1)
        const task = !ordered && /^\[([ xX])\]\s+(.+)$/.exec(value)
        items.push(<li key={index} className={task ? 'markdown-check' : undefined}>
          {task && <span role="checkbox" aria-checked={task[1] !== ' '} aria-label={task[2]}>{task[1] !== ' ' ? '☑' : '☐'}</span>}
          {inline(task ? task[2] : value, openLink)}
        </li>)
      }
      index--
      blocks.push(createElement(ordered ? 'ol' : 'ul', ordered ? { key, start: Number(ordered[1]) } : { key }, items))
    } else {
      blocks.push(<div key={key}>{line ? inline(line, openLink) : '\u00a0'}</div>)
    }
  }
  return <div className="markdown">{blocks}</div>
}
