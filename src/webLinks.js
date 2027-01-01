const urlPattern = /(?:https?:\/\/|www\.)[^\s<>"'`[\]，。！？；、（）【】《》]+/gi

export function webUrl(raw) {
  if (typeof raw !== 'string' || raw.length > 2048) return null
  try {
    const url = new URL(/^www\./i.test(raw) ? `https://${raw}` : raw)
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url.href : null
  } catch {
    return null
  }
}

export function isBilibiliVideo(url) {
  const { hostname, pathname } = new URL(url)
  if (hostname === 'b23.tv') return /^\/[a-z0-9]+\/?$/i.test(pathname)
  return ['bilibili.com', 'www.bilibili.com', 'm.bilibili.com'].includes(hostname) &&
    /^\/(?:video\/(?:BV[a-zA-Z0-9]{10}|av[0-9]{1,20})|bangumi\/play\/(?:ep|ss)[0-9]+)\/?$/.test(pathname)
}

export function isYouTubeVideo(url) {
  const { hostname, pathname, searchParams } = new URL(url)
  const match = /^\/(?:shorts\/|live\/)?([\w-]{11})\/?$/.exec(pathname)
  if (hostname === 'youtu.be') return Boolean(match && pathname.split('/').filter(Boolean).length === 1)
  if (!['youtube.com', 'www.youtube.com', 'm.youtube.com'].includes(hostname)) return false
  return pathname === '/watch' ? /^[\w-]{11}$/.test(searchParams.get('v') || '') : Boolean(match)
}

function trimUrl(match) {
  let candidate = match.replace(/[.,!?;:]+$/, '')
  while (candidate.endsWith(')') && (candidate.match(/\)/g)?.length || 0) > (candidate.match(/\(/g)?.length || 0)) {
    candidate = candidate.slice(0, -1)
  }
  return candidate
}

export function webContent(text) {
  const links = new Map()
  let inCode = false
  const lines = text.split('\n').filter(line => {
    if (inCode ? /^\s*```\s*$/.test(line) : /^\s*```/.test(line)) {
      inCode = !inCode
      return true
    }
    if (inCode) return true
    const trimmed = line.trim()
    const markdown = /^\[([^\]]+)\]\((.+)\)$/.exec(trimmed)
    if (markdown) {
      const url = webUrl(markdown[2])
      if (url) {
        links.set(url, markdown[1])
        return false
      }
    }
    let standalone = false
    const prose = line.replace(/`[^`]+`/g, part => ' '.repeat(part.length))
    for (const match of prose.matchAll(urlPattern)) {
      // Avoid matching a URL-looking fragment in an email address or hostname.
      if (/[\w@.]/.test(line[match.index - 1] || '')) continue
      const candidate = trimUrl(match[0])
      const url = webUrl(candidate)
      if (!url) continue
      if (!links.has(url)) links.set(url, '')
      if (trimmed === candidate || trimmed === `<${candidate}>`) standalone = true
    }
    return !standalone
  })
  return { text: links.size ? lines.join('\n').trim() : text, links: [...links] }
}
