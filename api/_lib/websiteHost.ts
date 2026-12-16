/** Canonical host / event-source URL keys for shared-website grouping and dedupe. */

export function stripWwwFromHostname(hostname: string): string {
  const host = hostname.trim().toLowerCase()
  return host.startsWith('www.') ? host.slice(4) : host
}

/** Host key from a URL or bare hostname: lowercase, no leading www. */
export function normalizeWebsiteHost(urlOrHostname: string): string {
  const raw = urlOrHostname.trim()
  if (!raw) return ''

  try {
    const hostname = raw.includes('://') ? new URL(raw).hostname : raw.split('/')[0]?.split(':')[0] ?? raw
    return stripWwwFromHostname(hostname)
  } catch {
    return stripWwwFromHostname(raw.replace(/^https?:\/\//i, '').split('/')[0] ?? raw)
  }
}

/** Normalize shop website for storage/compare: https, no credentials, trim trailing slash on path. */
export function normalizeShopWebsite(raw: string | null | undefined): string | null {
  if (!raw?.trim()) return null
  let value = raw.trim()
  if (!/^https?:\/\//i.test(value)) {
    value = `https://${value}`
  }
  try {
    const url = new URL(value)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
    url.protocol = 'https:'
    url.username = ''
    url.password = ''
    url.hash = ''
    if (url.pathname.length > 1) {
      url.pathname = url.pathname.replace(/\/+$/, '')
    }
    return url.toString()
  } catch {
    return null
  }
}

/**
 * Dedupe key for shop_event_sources URLs: host (no www) + path (no trailing slash), ignores http/https.
 */
export function normalizeEventSourceUrlKey(url: string): string {
  const trimmed = url.trim()
  if (!trimmed) return ''

  try {
    const parsed = new URL(trimmed)
    const host = stripWwwFromHostname(parsed.hostname)
    let path = parsed.pathname.replace(/\/+$/, '')
    if (path === '/') path = ''
    const port =
      parsed.port && !((parsed.protocol === 'https:' && parsed.port === '443') || (parsed.protocol === 'http:' && parsed.port === '80'))
        ? `:${parsed.port}`
        : ''
    return `${host}${port}${path}`.toLowerCase()
  } catch {
    return trimmed.toLowerCase()
  }
}
