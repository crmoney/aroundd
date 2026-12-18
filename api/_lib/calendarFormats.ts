import { parse as parseHtml } from 'node-html-parser'
import { stripImportedEventTitle, textClearlySaysFree } from './eventNormalize.js'
import type { ParsedEventFact } from './eventReader.js'

type JsonObject = Record<string, unknown>

function asObject(value: unknown): JsonObject | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as JsonObject) : null
}

function readText(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const text = parseHtml(value).text.replace(/\s+/g, ' ').trim()
  return text || undefined
}

function isCancelledTitle(title: string): boolean {
  return /^\s*(?:\[?\s*cancell?ed\s*\]?\s*[:\-–—]?)/i.test(title)
}

function stripCancelledPrefix(title: string): string {
  return title.replace(/^\s*\[?\s*cancell?ed\s*\]?\s*[:\-–—]?\s*/i, '').trim()
}

// ---------------------------------------------------------------------------
// WordPress "The Events Calendar" (tribe) REST API
// ---------------------------------------------------------------------------

export function isTribeEventsCalendarHtml(html: string): boolean {
  const lower = html.toLowerCase()
  return (
    lower.includes('tribe-events') ||
    lower.includes('/wp-json/tribe/') ||
    lower.includes('the events calendar')
  )
}

/** REST root from <link rel="https://api.w.org/">, falling back to /wp-json/ on the page origin. */
export function wordpressApiRoot(html: string, pageUrl: string): string {
  const root = parseHtml(html)
  const href = root.querySelector('link[rel="https://api.w.org/"]')?.getAttribute('href')?.trim()
  try {
    if (href) {
      const resolved = new URL(href, pageUrl)
      if (resolved.origin === new URL(pageUrl).origin) {
        return resolved.toString().replace(/\/?$/, '/')
      }
    }
    return `${new URL(pageUrl).origin}/wp-json/`
  } catch {
    return `${new URL(pageUrl).origin}/wp-json/`
  }
}

function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10)
}

export function tribeEventsApiUrl(apiRoot: string, windowDays: number): string {
  const start = new Date()
  const end = new Date(start.getTime() + windowDays * 24 * 60 * 60 * 1000)
  const url = new URL('tribe/events/v1/events', apiRoot)
  url.searchParams.set('start_date', isoDay(start))
  url.searchParams.set('end_date', `${isoDay(end)} 23:59:59`)
  url.searchParams.set('per_page', '50')
  return url.toString()
}

export function isTribeEventsApiUrl(url: string): boolean {
  return /\/wp-json\/tribe\/events\/v1\/events/i.test(url)
}

function tribeUtcToIso(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined
  const match = value.trim().match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2})?)$/)
  if (!match) return undefined
  const iso = new Date(`${match[1]}T${match[2]}Z`)
  return Number.isNaN(iso.getTime()) ? undefined : iso.toISOString()
}

function mapTribeEvent(raw: JsonObject): ParsedEventFact | null {
  const rawTitle = readText(raw.title)
  const startDate = tribeUtcToIso(raw.utc_start_date)
  if (!rawTitle || !startDate) return null

  const cancelled = isCancelledTitle(rawTitle)
  const title = stripImportedEventTitle(cancelled ? stripCancelledPrefix(rawTitle) : rawTitle)
  if (!title) return null

  const venue = asObject(raw.venue)
  const description = readText(raw.excerpt) ?? readText(raw.description)
  const cost = readText(raw.cost)
  const costValues = asObject(raw.cost_details)?.values
  const numericCosts = Array.isArray(costValues)
    ? costValues.map((value) => Number.parseFloat(String(value))).filter(Number.isFinite)
    : []
  const isFree =
    (numericCosts.length > 0 && numericCosts.every((value) => value === 0)) ||
    textClearlySaysFree(cost, title, description)

  return {
    title,
    startDate,
    endDate: tribeUtcToIso(raw.utc_end_date),
    cancelled,
    location: venue
      ? {
          name: readText(venue.venue),
          street: readText(venue.address),
          city: readText(venue.city),
          region: readText(venue.state) ?? readText(venue.stateprovince),
        }
      : undefined,
    isFree,
    priceText: isFree ? null : (cost?.slice(0, 120) ?? null),
    performers: [],
    eventUrl: typeof raw.url === 'string' && raw.url.trim() ? raw.url.trim() : null,
    description: description ?? null,
  }
}

export function parseTribeEventsPage(body: string): { events: ParsedEventFact[]; nextUrl: string | null } {
  let payload: JsonObject | null
  try {
    payload = asObject(JSON.parse(body) as unknown)
  } catch {
    return { events: [], nextUrl: null }
  }
  if (!payload || !Array.isArray(payload.events)) return { events: [], nextUrl: null }

  const events: ParsedEventFact[] = []
  for (const entry of payload.events) {
    const obj = asObject(entry)
    const mapped = obj ? mapTribeEvent(obj) : null
    if (mapped) events.push(mapped)
  }
  const next = typeof payload.next_rest_url === 'string' ? payload.next_rest_url.trim() : ''
  return { events, nextUrl: next || null }
}

// ---------------------------------------------------------------------------
// Squarespace events collections (?format=json)
// ---------------------------------------------------------------------------

export function isSquarespaceHtml(html: string): boolean {
  const lower = html.toLowerCase()
  return (
    lower.includes('static1.squarespace.com') ||
    lower.includes('squarespace_context') ||
    lower.includes('this is squarespace')
  )
}

export function squarespaceJsonUrl(pageUrl: string): string {
  const url = new URL(pageUrl)
  url.searchParams.set('format', 'json')
  return url.toString()
}

function epochToIso(value: unknown): string | undefined {
  const ms = typeof value === 'number' ? value : Number.parseInt(String(value ?? ''), 10)
  if (!Number.isFinite(ms) || ms <= 0) return undefined
  return new Date(ms).toISOString()
}

function mapSquarespaceItem(raw: JsonObject, origin: string): ParsedEventFact | null {
  const rawTitle = readText(raw.title)
  const startDate = epochToIso(raw.startDate)
  if (!rawTitle || !startDate) return null

  const cancelled = isCancelledTitle(rawTitle)
  const title = stripImportedEventTitle(cancelled ? stripCancelledPrefix(rawTitle) : rawTitle)
  if (!title) return null

  const location = asObject(raw.location)
  const line2 = readText(location?.addressLine2)
  const [city, region] = (line2 ?? '').split(',').map((part) => part.trim())
  const excerpt = readText(raw.excerpt)

  let eventUrl: string | null = null
  if (typeof raw.fullUrl === 'string' && raw.fullUrl.trim()) {
    try {
      eventUrl = new URL(raw.fullUrl, origin).toString()
    } catch {
      eventUrl = null
    }
  }

  const isFree = textClearlySaysFree(title, excerpt)
  return {
    title,
    startDate,
    endDate: epochToIso(raw.endDate),
    cancelled,
    location: location
      ? {
          name: readText(location.addressTitle),
          street: readText(location.addressLine1),
          city: city || undefined,
          region: region || undefined,
        }
      : undefined,
    isFree,
    priceText: null,
    performers: [],
    eventUrl,
    description: excerpt ?? null,
  }
}

export function parseSquarespaceEvents(body: string, pageUrl: string): ParsedEventFact[] {
  let payload: JsonObject | null
  try {
    payload = asObject(JSON.parse(body) as unknown)
  } catch {
    return []
  }
  if (!payload) return []

  const origin = new URL(pageUrl).origin
  const list = Array.isArray(payload.upcoming)
    ? payload.upcoming
    : Array.isArray(payload.items)
      ? payload.items
      : []

  const events: ParsedEventFact[] = []
  for (const entry of list) {
    const obj = asObject(entry)
    const mapped = obj ? mapSquarespaceItem(obj, origin) : null
    if (mapped) events.push(mapped)
  }
  return events
}
