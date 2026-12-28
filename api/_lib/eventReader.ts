import dns from 'node:dns/promises'
import { fromZonedTime } from 'date-fns-tz'
import ipaddr from 'ipaddr.js'
import ical from 'node-ical'
import { parse as parseHtml } from 'node-html-parser'
import {
  isSquarespaceHtml,
  isTribeEventsApiUrl,
  isTribeEventsCalendarHtml,
  parseSquarespaceEvents,
  parseTribeEventsPage,
  squarespaceJsonUrl,
  tribeEventsApiUrl,
  wordpressApiRoot,
} from './calendarFormats.js'
import {
  formatNumericPriceText,
  stripImportedEventTitle,
  textClearlySaysFree,
} from './eventNormalize.js'
import { classifyNetworkError, httpFailureReason } from './fetchErrors.js'
import { fetchWithHostPolicies } from './hostFetch.js'
import { htmlToPlainLines, htmlToPlainText, plainTextOrNull } from './plainText.js'

export const MAX_REQUESTS_PER_SOURCE = 25
/** Pages of The Events Calendar REST results to follow (50 events each). */
export const MAX_TRIBE_PAGES = 12
/** How far ahead calendar APIs are queried. */
export const EVENT_WINDOW_DAYS = 90

export const USER_AGENT = 'Mozilla/5.0 (compatible; arounddBot/1.0)'
export const MAX_URL_LENGTH = 500
export const MAX_REDIRECTS = 3
export const FETCH_TIMEOUT_MS = 8_000
export const MAX_BODY_BYTES = 2_000_000

export type ParsedEventFact = {
  title: string
  startDate: string
  endDate?: string
  cancelled: boolean
  location?: {
    name?: string
    street?: string
    city?: string
    region?: string
    /** Full one-line address when the source gives it as free text (e.g. .ics LOCATION). */
    address?: string
  }
  /** Venue text to store as-is when no place matches (set by .ics LOCATION). */
  venue?: { name: string | null; address: string | null }
  isFree: boolean
  priceText: string | null
  performers: string[]
  eventUrl: string | null
  /** Plain-text description, used for classification only (never stored verbatim). */
  description?: string | null
  /** Stable id from the source (ics UID + start, tribe id); otherwise derived from the URL. */
  externalId?: string
}

export type ReadEventsErrorCode =
  | 'blocked_url'
  | 'timeout'
  | 'not_supported'
  | 'fetch_failed'
  | 'robots_disallowed'

type JsonObject = Record<string, unknown>

export class RobotsCache {
  private rulesByOrigin = new Map<string, ParsedRobots>()

  async assertAllowed(url: URL): Promise<void> {
    const origin = url.origin
    let rules = this.rulesByOrigin.get(origin)
    if (!rules) {
      rules = await fetchAndParseRobots(origin)
      this.rulesByOrigin.set(origin, rules)
    }
    if (isDisallowed(url.pathname, rules)) {
      throw new Error('robots_disallowed')
    }
  }
}

type AgentRules = {
  disallow: string[]
  allow: string[]
}

type ParsedRobots = {
  star: AgentRules
  arounddBot: AgentRules
}

function isBlockedIpAddress(ip: string): boolean {
  try {
    const addr = ipaddr.parse(ip)
    const range = addr.range()
    const blocked = new Set([
      'private',
      'loopback',
      'linkLocal',
      'multicast',
      'broadcast',
      'reserved',
      'uniqueLocal',
      'unspecified',
    ])
    return blocked.has(range)
  } catch {
    return true
  }
}

async function assertHostnameAllowed(hostname: string): Promise<void> {
  const host = hostname.trim().toLowerCase()
  if (!host || host === 'localhost' || host.endsWith('.localhost')) {
    throw new Error('blocked_url')
  }

  const addresses = await dns.lookup(host, { all: true, verbatim: true }).catch((err: NodeJS.ErrnoException) => {
    if (err.code === 'ENOTFOUND' || err.code === 'EAI_AGAIN') {
      throw new Error('dns_not_found')
    }
    throw new Error('fetch_failed')
  })

  if (!addresses.length) throw new Error('blocked_url')

  for (const entry of addresses) {
    if (isBlockedIpAddress(entry.address)) {
      throw new Error('blocked_url')
    }
  }
}

export function validatePublicUrl(raw: string): URL {
  if (raw.length > MAX_URL_LENGTH) throw new Error('blocked_url')

  let url: URL
  try {
    url = new URL(raw)
  } catch {
    throw new Error('blocked_url')
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('blocked_url')
  if (url.username || url.password) throw new Error('blocked_url')

  const port = url.port
  if (port) {
    const allowed =
      (url.protocol === 'http:' && port === '80') ||
      (url.protocol === 'https:' && port === '443')
    if (!allowed) throw new Error('blocked_url')
  }

  if (!url.hostname) throw new Error('blocked_url')
  return url
}

function concatenateUint8(chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0)
  const out = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    out.set(chunk, offset)
    offset += chunk.byteLength
  }
  return out
}

async function readResponseBody(response: Response): Promise<string> {
  const contentLength = response.headers.get('content-length')
  if (contentLength && Number.parseInt(contentLength, 10) > MAX_BODY_BYTES) {
    throw new Error('too_large')
  }

  const reader = response.body?.getReader()
  if (!reader) throw new Error('fetch_failed')

  const chunks: Uint8Array[] = []
  let total = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    if (!value) continue
    total += value.byteLength
    if (total > MAX_BODY_BYTES) throw new Error('too_large')
    chunks.push(value)
  }

  return new TextDecoder('utf-8', { fatal: false }).decode(concatenateUint8(chunks))
}

export async function fetchUrlContent(
  startUrl: URL,
  accept: string,
  timeoutMs: number = FETCH_TIMEOUT_MS,
): Promise<{ body: string; contentType: string; finalUrl: string }> {
  let current = startUrl

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    await assertHostnameAllowed(current.hostname)

    let response: Response
    try {
      response = await fetchWithHostPolicies(
        current,
        {
          method: 'GET',
          redirect: 'manual',
          headers: { Accept: accept, 'User-Agent': USER_AGENT },
        },
        timeoutMs,
      )
    } catch (err) {
      if (err instanceof Error) {
        if (err.message === 'rate_limited') throw err
        if (err.name === 'AbortError') throw new Error('timeout')
      }
      throw new Error(classifyNetworkError(err))
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location')
      if (!location || hop >= MAX_REDIRECTS) throw new Error(httpFailureReason(response.status))
      current = new URL(location, current)
      continue
    }

    if (!response.ok) throw new Error(httpFailureReason(response.status))

    const contentType = (response.headers.get('content-type') ?? '').toLowerCase()
    const body = await readResponseBody(response)
    return { body, contentType, finalUrl: current.toString() }
  }

  throw new Error('fetch_failed')
}

async function fetchAndParseRobots(origin: string): Promise<ParsedRobots> {
  const emptyRules = (): AgentRules => ({ disallow: [], allow: [] })
  const parsed: ParsedRobots = { star: emptyRules(), arounddBot: emptyRules() }
  try {
    const robotsUrl = new URL('/robots.txt', origin)
    const { body } = await fetchUrlContent(
      robotsUrl,
      'text/plain,text/html,application/xhtml+xml',
    )
    let agent: 'star' | 'arounddBot' | null = null
    for (const line of body.split('\n')) {
      const trimmed = line.split('#')[0]?.trim() ?? ''
      if (!trimmed) continue
      const agentMatch = /^user-agent:\s*(.+)$/i.exec(trimmed)
      if (agentMatch) {
        const name = agentMatch[1].trim().toLowerCase()
        if (name === '*') agent = 'star'
        else if (name === 'arounddbot' || USER_AGENT.toLowerCase().includes(name)) agent = 'arounddBot'
        else agent = null
        continue
      }
      const disallowMatch = /^disallow:\s*(.*)$/i.exec(trimmed)
      if (disallowMatch && agent) {
        parsed[agent].disallow.push(disallowMatch[1]?.trim() ?? '')
        continue
      }
      const allowMatch = /^allow:\s*(.*)$/i.exec(trimmed)
      if (allowMatch && agent) {
        parsed[agent].allow.push(allowMatch[1]?.trim() ?? '')
      }
    }
  } catch {
    // No robots or unreachable — allow
  }
  return parsed
}

function longestMatchingRule(pathname: string, rules: string[]): string | null {
  let best: string | null = null
  for (const rule of rules) {
    if (rule === '') {
      if (best === null || best.length === 0) best = ''
      continue
    }
    if (pathname.startsWith(rule) && (best === null || rule.length > best.length)) {
      best = rule
    }
  }
  return best
}

function isDisallowed(pathname: string, rules: ParsedRobots): boolean {
  const disallow = [...rules.star.disallow, ...rules.arounddBot.disallow]
  const allow = [...rules.star.allow, ...rules.arounddBot.allow]
  const matchedDisallow = longestMatchingRule(pathname, disallow)
  const matchedAllow = longestMatchingRule(pathname, allow)
  if (matchedAllow !== null && (matchedDisallow === null || matchedAllow.length >= matchedDisallow.length)) {
    return false
  }
  return matchedDisallow !== null
}

function isEventType(value: unknown): boolean {
  if (typeof value === 'string') return value === 'Event' || value.endsWith('Event')
  if (Array.isArray(value)) return value.some(isEventType)
  return false
}

function collectJsonObjects(value: unknown, out: JsonObject[]): void {
  if (value == null) return
  if (Array.isArray(value)) {
    for (const item of value) collectJsonObjects(item, out)
    return
  }
  if (typeof value !== 'object') return
  const obj = value as JsonObject
  out.push(obj)
  if (Array.isArray(obj['@graph'])) collectJsonObjects(obj['@graph'], out)
}

function readString(value: unknown): string | undefined {
  if (typeof value === 'string' && value.trim()) return value.trim()
  return undefined
}

function readPostalAddress(value: unknown): {
  street?: string
  city?: string
  region?: string
} {
  if (typeof value === 'string') return { street: value.trim() }
  if (!value || typeof value !== 'object') return {}
  const addr = value as JsonObject
  return {
    street: readString(addr.streetAddress),
    city: readString(addr.addressLocality),
    region: readString(addr.addressRegion),
  }
}

function readOffers(event: JsonObject): Array<{ price?: number | string; url?: string }> {
  const offers = event.offers
  if (!offers) return []
  const list = Array.isArray(offers) ? offers : [offers]
  return list
    .filter((item): item is JsonObject => item != null && typeof item === 'object')
    .map((offer) => ({
      price: offer.price as number | string | undefined,
      url: readString(offer.url),
    }))
}

function readPerformers(event: JsonObject): string[] {
  const performer = event.performer
  if (!performer) return []
  const list = Array.isArray(performer) ? performer : [performer]
  const names: string[] = []
  for (const entry of list) {
    if (typeof entry === 'string') names.push(entry.trim())
    else if (entry && typeof entry === 'object') {
      const name = readString((entry as JsonObject).name)
      if (name) names.push(name)
    }
  }
  return [...new Set(names.filter(Boolean))].slice(0, 10)
}

function isCancelledStatus(eventStatus: string | undefined): boolean {
  return (eventStatus ?? '').toLowerCase().includes('cancelled')
}

/**
 * JSON-LD dates without an offset ("2026-12-20T19:00") are local to the venue.
 * Convert those to UTC so Postgres doesn't read them as UTC.
 */
export function normalizeEventDate(value: string, timezone: string): string {
  const trimmed = value.trim()
  if (/[zZ]$|[+-]\d{2}:?\d{2}$/.test(trimmed)) return trimmed
  const match = trimmed.match(/^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}(?::\d{2})?))?$/)
  if (!match) return trimmed
  const time = match[2] ?? '00:00'
  const utc = fromZonedTime(`${match[1]}T${time.length === 5 ? `${time}:00` : time}`, timezone)
  return Number.isNaN(utc.getTime()) ? trimmed : utc.toISOString()
}

function readDescriptionText(value: unknown): string | undefined {
  const raw = readString(value)
  if (!raw) return undefined
  const text = parseHtml(raw).text.replace(/\s+/g, ' ').trim()
  return text ? text.slice(0, 2000) : undefined
}

function mapJsonLdEvent(event: JsonObject, pageUrl: string, timezone: string): ParsedEventFact | null {
  const title = readString(event.name)
  const startRaw = readString(event.startDate)
  if (!title || !startRaw) return null
  const startDate = normalizeEventDate(startRaw, timezone)
  const endRaw = readString(event.endDate)
  const description = readDescriptionText(event.description)

  const offers = readOffers(event)
  const offer = offers[0]
  const priceRaw = formatNumericPriceText(offer?.price)
  const isFree =
    event.isAccessibleForFree === true ||
    event.isAccessibleForFree === 'true' ||
    (priceRaw != null && Number.parseFloat(priceRaw) === 0) ||
    (priceRaw == null && textClearlySaysFree(title, description))

  const locationRaw = event.location
  let location: ParsedEventFact['location']
  if (locationRaw && typeof locationRaw === 'object') {
    const place = locationRaw as JsonObject
    const addr = readPostalAddress(place.address)
    location = {
      name: readString(place.name),
      street: addr.street,
      city: addr.city,
      region: addr.region,
    }
  }

  return {
    title: stripImportedEventTitle(title),
    startDate,
    endDate: endRaw ? normalizeEventDate(endRaw, timezone) : undefined,
    cancelled: isCancelledStatus(readString(event.eventStatus)),
    location,
    isFree,
    priceText: isFree ? null : priceRaw,
    performers: readPerformers(event),
    eventUrl: readString(event.url) ?? pageUrl,
    description: description ?? null,
  }
}

function extractEventObjects(objects: JsonObject[]): JsonObject[] {
  const events: JsonObject[] = []
  for (const obj of objects) {
    if (isEventType(obj['@type'])) {
      events.push(obj)
    }
    const type = obj['@type']
    const types = Array.isArray(type) ? type : type ? [type] : []
    if (types.some((t) => t === 'ItemList')) {
      const elements = obj.itemListElement
      const list = Array.isArray(elements) ? elements : elements ? [elements] : []
      for (const element of list) {
        if (!element || typeof element !== 'object') continue
        const el = element as JsonObject
        const item = el.item ?? el
        if (item && typeof item === 'object' && isEventType((item as JsonObject)['@type'])) {
          events.push(item as JsonObject)
        }
      }
    }
  }
  return events
}

export function parseEventsFromHtml(
  html: string,
  pageUrl: string,
  timezone = 'America/New_York',
): ParsedEventFact[] {
  return parseJsonLdEvents(html, pageUrl, timezone)
}

export function dedupeParsedEvents(events: ParsedEventFact[]): ParsedEventFact[] {
  const map = new Map<string, ParsedEventFact>()
  for (const event of events) {
    const key = event.eventUrl ?? `${event.title}|${event.startDate}`
    if (!map.has(key)) map.set(key, event)
  }
  return [...map.values()]
}

function parseJsonLdEvents(html: string, pageUrl: string, timezone: string): ParsedEventFact[] {
  const root = parseHtml(html)
  const scripts = root.querySelectorAll('script[type="application/ld+json"]')
  const objects: JsonObject[] = []

  for (const script of scripts) {
    const raw = script.text?.trim()
    if (!raw) continue
    try {
      collectJsonObjects(JSON.parse(raw) as unknown, objects)
    } catch {
      // ignore
    }
  }

  const eventObjects = extractEventObjects(objects)
  const facts: ParsedEventFact[] = []
  for (const obj of eventObjects) {
    const mapped = mapJsonLdEvent(obj, pageUrl, timezone)
    if (mapped) facts.push(mapped)
  }
  return facts
}

function readOgTitle(html: string): string | undefined {
  const root = parseHtml(html)
  return (
    root.querySelector('meta[property="og:title"]')?.getAttribute('content') ??
    root.querySelector('meta[name="og:title"]')?.getAttribute('content')
  )?.trim()
}

function isEventbriteOrganizerUrl(url: string): boolean {
  try {
    const parsed = new URL(url)
    return /eventbrite\.com$/i.test(parsed.hostname) && /^\/o\//.test(parsed.pathname)
  } catch {
    return false
  }
}

function extractEventbriteEventLinks(html: string, baseUrl: string): string[] {
  const root = parseHtml(html)
  const links = new Set<string>()
  for (const anchor of root.querySelectorAll('a[href]')) {
    const href = anchor.getAttribute('href')
    if (!href) continue
    try {
      const absolute = new URL(href, baseUrl)
      if (/eventbrite\.com$/i.test(absolute.hostname) && /\/e\//.test(absolute.pathname)) {
        links.add(absolute.toString().split('?')[0] ?? absolute.toString())
      }
    } catch {
      // skip
    }
  }
  return [...links].slice(0, 15)
}

function icalDateToIso(value: unknown): string | undefined {
  if (!value) return undefined
  if (value instanceof Date) return value.toISOString()
  if (typeof value === 'object' && value !== null && 'toISOString' in value) {
    const fn = (value as { toISOString?: () => string }).toISOString
    if (typeof fn === 'function') return fn.call(value)
  }
  return undefined
}

function icalRawText(value: unknown): string {
  if (typeof value === 'string') return value
  if (value && typeof value === 'object' && 'val' in value) {
    return String((value as { val: unknown }).val ?? '')
  }
  return ''
}

/** .ics LOCATION: first line is the venue name, any remaining lines are the address. */
export function parseIcsLocation(raw: unknown): {
  venue: NonNullable<ParsedEventFact['venue']>
  location: ParsedEventFact['location']
} | null {
  const lines = htmlToPlainLines(icalRawText(raw).replace(/\\n/gi, '\n'))
  if (lines.length === 0) return null
  const name = lines[0].slice(0, 200)
  const address = lines.slice(1).join(', ').slice(0, 300) || null
  const parsed = parseLocationText(lines.join(', '))
  return {
    venue: { name, address },
    location: { ...parsed, name: parsed?.name ?? name },
  }
}

/** Split a free-text LOCATION like "Venue, 123 Main St, Savannah, GA 31401". */
export function parseLocationText(text: string): ParsedEventFact['location'] | undefined {
  const value = text.replace(/\s+/g, ' ').trim()
  if (!value) return undefined
  const parts = value.split(/\s*,\s*/).filter(Boolean)
  const streetIdx = parts.findIndex((part) => /^\d+[a-z]?\s+\S/i.test(part))
  const name = streetIdx === 0 ? undefined : parts[0]
  const street = streetIdx >= 0 ? parts[streetIdx] : undefined
  const afterStreet = streetIdx >= 0 ? parts.slice(streetIdx + 1) : []
  const stateZip = afterStreet.findIndex((part) => /^[A-Z]{2}(?:\s+\d{5}(?:-\d{4})?)?$/.test(part))
  const city = stateZip > 0 ? afterStreet[stateZip - 1] : afterStreet[0]
  const region = stateZip >= 0 ? afterStreet[stateZip]?.slice(0, 2) : undefined
  return {
    name,
    street,
    city: city && !/^\d/.test(city) && !/^(?:usa|united states)$/i.test(city) ? city : undefined,
    region,
    address: streetIdx >= 0 ? parts.slice(streetIdx).join(', ') : undefined,
  }
}

type IcsOccurrence = { start: unknown; end: unknown; event: Record<string, unknown> }

function icsOccurrences(entry: Parameters<typeof ical.expandRecurringEvent>[0]): IcsOccurrence[] {
  if (!entry.rrule) return [{ start: entry.start, end: entry.end, event: entry }]
  const from = new Date(Date.now() - 24 * 60 * 60 * 1000)
  const to = new Date(Date.now() + EVENT_WINDOW_DAYS * 24 * 60 * 60 * 1000)
  try {
    return ical
      .expandRecurringEvent(entry, { from, to })
      .slice(0, 60)
      .map((instance) => ({ start: instance.start, end: instance.end, event: instance.event }))
  } catch {
    return [{ start: entry.start, end: entry.end, event: entry }]
  }
}

export function parseIcsEvents(text: string): ParsedEventFact[] {
  const parsed = ical.sync.parseICS(text)
  const facts: ParsedEventFact[] = []

  for (const key of Object.keys(parsed)) {
    const entry = parsed[key]
    if (!entry || entry.type !== 'VEVENT') continue

    for (const occurrence of icsOccurrences(entry)) {
      const source = occurrence.event
      const title = htmlToPlainText(icalRawText(source.summary))
      const startDate = icalDateToIso(occurrence.start)
      if (!title || !startDate) continue
      const description = htmlToPlainText(icalRawText(source.description).replace(/\\n/gi, '\n')).slice(0, 2000)
      const isFree = textClearlySaysFree(title, description)
      const uid = typeof entry.uid === 'string' && entry.uid.trim() ? entry.uid.trim() : null
      const place = parseIcsLocation(source.location)
      facts.push({
        title: stripImportedEventTitle(title),
        startDate,
        endDate: icalDateToIso(occurrence.end),
        cancelled: String(source.status ?? '').toUpperCase() === 'CANCELLED',
        location: place?.location,
        venue: place ? place.venue : { name: null, address: null },
        isFree,
        priceText: null,
        performers: [],
        eventUrl: readString(source.url) ?? null,
        description: description || null,
        externalId: uid ? `ics:${uid}|${startDate}`.slice(0, 300) : undefined,
      })
    }
  }

  return facts
}

function isHtmlContent(contentType: string): boolean {
  return contentType.includes('text/html') || contentType.includes('application/xhtml')
}

function isCalendarContent(contentType: string): boolean {
  return (
    contentType.includes('text/calendar') ||
    contentType.includes('application/ics') ||
    contentType.includes('application/octet-stream')
  )
}

function isJsonContent(contentType: string): boolean {
  return contentType.includes('application/json') || contentType.includes('+json')
}

export type ReadEventsOptions = {
  robots?: RobotsCache
  checkRobots?: boolean
  /** IANA zone used for source dates that carry no offset. */
  timezone?: string
  /** Epoch ms; no new request starts after this, and requests are cut short to end by it. */
  deadlineAt?: number
  /** @internal shared fetch budget for fan-out reads */
  _session?: ReadSession
}

type ReadSession = {
  robots: RobotsCache
  checkRobots: boolean
  timezone: string
  deadlineAt: number | null
  requestsUsed: number
  detailFetchWarnings: number
}

const HTML_ACCEPT = 'text/html,application/xhtml+xml,text/calendar,text/plain'
const JSON_ACCEPT = 'application/json'

function createReadSession(options: ReadEventsOptions): ReadSession {
  return (
    options._session ?? {
      robots: options.robots ?? new RobotsCache(),
      checkRobots: options.checkRobots !== false,
      timezone: options.timezone ?? 'America/New_York',
      deadlineAt: options.deadlineAt ?? null,
      requestsUsed: 0,
      detailFetchWarnings: 0,
    }
  )
}

async function fetchProtectedPage(
  session: ReadSession,
  url: URL,
  accept: string,
): Promise<{ body: string; contentType: string; finalUrl: string }> {
  if (session.requestsUsed >= MAX_REQUESTS_PER_SOURCE) {
    throw new Error('fetch_failed')
  }
  const remainingMs = session.deadlineAt == null ? FETCH_TIMEOUT_MS : session.deadlineAt - Date.now()
  if (remainingMs < 1_000) {
    throw new Error('timeout')
  }
  session.requestsUsed += 1
  if (session.checkRobots) {
    await session.robots.assertAllowed(url)
  }
  return fetchUrlContent(url, accept, Math.min(FETCH_TIMEOUT_MS, remainingMs))
}

/** Follow The Events Calendar REST pagination for the next EVENT_WINDOW_DAYS. */
async function readTribeEvents(session: ReadSession, firstUrl: string): Promise<ParsedEventFact[]> {
  const events: ParsedEventFact[] = []
  const origin = new URL(firstUrl).origin
  let nextUrl: string | null = firstUrl

  for (let page = 0; nextUrl && page < MAX_TRIBE_PAGES; page += 1) {
    if (session.requestsUsed >= MAX_REQUESTS_PER_SOURCE) break
    const pageUrl = validatePublicUrl(nextUrl)
    if (pageUrl.origin !== origin) break
    let fetched: { body: string; contentType: string }
    try {
      fetched = await fetchProtectedPage(session, pageUrl, JSON_ACCEPT)
    } catch (err) {
      if (page === 0) throw err
      session.detailFetchWarnings += 1
      break
    }
    if (!isJsonContent(fetched.contentType)) break
    const parsed = parseTribeEventsPage(fetched.body)
    events.push(...parsed.events)
    nextUrl = parsed.nextUrl
  }

  return dedupeParsedEvents(events)
}

async function readSquarespaceEvents(session: ReadSession, pageUrl: string): Promise<ParsedEventFact[]> {
  const jsonUrl = validatePublicUrl(squarespaceJsonUrl(pageUrl))
  const fetched = await fetchProtectedPage(session, jsonUrl, JSON_ACCEPT)
  if (!isJsonContent(fetched.contentType)) return []
  return dedupeParsedEvents(parseSquarespaceEvents(fetched.body, fetched.finalUrl))
}

function cleanLocation(location: ParsedEventFact['location']): ParsedEventFact['location'] {
  if (!location) return undefined
  const cleaned = {
    name: plainTextOrNull(location.name) ?? undefined,
    street: plainTextOrNull(location.street) ?? undefined,
    city: plainTextOrNull(location.city) ?? undefined,
    region: plainTextOrNull(location.region) ?? undefined,
    address: plainTextOrNull(location.address) ?? undefined,
  }
  return Object.values(cleaned).some(Boolean) ? cleaned : undefined
}

/** Every parser's output goes through here: no markup or entities reach the sync or the site. */
export function cleanParsedEvent(fact: ParsedEventFact): ParsedEventFact | null {
  const title = htmlToPlainText(fact.title)
  if (!title) return null
  return {
    ...fact,
    title,
    location: cleanLocation(fact.location),
    venue: fact.venue
      ? {
          name: plainTextOrNull(fact.venue.name, 200),
          address: plainTextOrNull(fact.venue.address, 300),
        }
      : undefined,
    priceText: plainTextOrNull(fact.priceText),
    performers: fact.performers.map((name) => htmlToPlainText(name)).filter(Boolean),
    description: plainTextOrNull(fact.description, 2000),
  }
}

export async function readEventsFromUrl(
  rawUrl: string,
  options: ReadEventsOptions = {},
): Promise<{ events: ParsedEventFact[]; finalUrl: string; ogTitle?: string; detailFetchWarnings: number }> {
  const result = await readEventsFromUrlRaw(rawUrl, options)
  return {
    ...result,
    events: result.events
      .map(cleanParsedEvent)
      .filter((event): event is ParsedEventFact => event != null),
    ogTitle: result.ogTitle ? htmlToPlainText(result.ogTitle) || undefined : undefined,
  }
}

async function readEventsFromUrlRaw(
  rawUrl: string,
  options: ReadEventsOptions,
): Promise<{ events: ParsedEventFact[]; finalUrl: string; ogTitle?: string; detailFetchWarnings: number }> {
  const session = createReadSession(options)
  const startUrl = validatePublicUrl(rawUrl)

  if (isTribeEventsApiUrl(startUrl.toString())) {
    const events = await readTribeEvents(session, startUrl.toString())
    return { events, finalUrl: startUrl.toString(), detailFetchWarnings: session.detailFetchWarnings }
  }

  const { body, contentType, finalUrl } = await fetchProtectedPage(session, startUrl, HTML_ACCEPT)

  if (isCalendarContent(contentType) || finalUrl.toLowerCase().endsWith('.ics')) {
    return { events: parseIcsEvents(body), finalUrl, detailFetchWarnings: session.detailFetchWarnings }
  }

  if (!isHtmlContent(contentType)) {
    throw new Error('not_html')
  }

  let events = parseJsonLdEvents(body, finalUrl, session.timezone)

  // JSON-LD on a Tribe list page only covers the first page; the REST API covers the full window.
  if (isTribeEventsCalendarHtml(body)) {
    try {
      const apiUrl = tribeEventsApiUrl(wordpressApiRoot(body, finalUrl), EVENT_WINDOW_DAYS)
      const fromApi = await readTribeEvents(session, apiUrl)
      if (fromApi.length > 0) events = fromApi
    } catch {
      session.detailFetchWarnings += 1
    }
  }

  if (events.length === 0 && isSquarespaceHtml(body)) {
    try {
      events = await readSquarespaceEvents(session, finalUrl)
    } catch {
      session.detailFetchWarnings += 1
    }
  }

  if (events.length === 0 && isEventbriteOrganizerUrl(finalUrl)) {
    const childLinks = extractEventbriteEventLinks(body, finalUrl)
    const childOptions: ReadEventsOptions = {
      robots: session.robots,
      checkRobots: false,
      timezone: session.timezone,
      _session: session,
    }
    for (const link of childLinks) {
      if (session.requestsUsed >= MAX_REQUESTS_PER_SOURCE) break
      try {
        const child = await readEventsFromUrl(link, childOptions)
        events.push(...child.events)
      } catch {
        // skip failed child links
      }
    }
    events = dedupeParsedEvents(events)
  }

  const ogTitle = events.length === 0 ? readOgTitle(body) : undefined
  return { events, finalUrl, ogTitle, detailFetchWarnings: session.detailFetchWarnings }
}

export function mapImportSingleEvent(
  events: ParsedEventFact[],
  finalUrl: string,
  ogTitle?: string,
): {
  url: string
  name?: string
  startDate?: string
  endDate?: string
  eventStatus?: string
  location?: {
    name?: string
    address?: { street?: string; city?: string; region?: string }
  }
  offers?: Array<{ price?: number | string; priceCurrency?: string; url?: string }>
  isAccessibleForFree?: boolean
  performers?: string[]
  ogTitle?: string
  no_event_data?: boolean
} {
  const event = events[0]
  if (!event) {
    return {
      url: finalUrl,
      ogTitle,
      no_event_data: true,
    }
  }

  return {
    url: event.eventUrl ?? finalUrl,
    name: event.title,
    startDate: event.startDate,
    endDate: event.endDate,
    eventStatus: event.cancelled ? 'EventCancelled' : 'EventScheduled',
    location: event.location
      ? {
          name: event.location.name,
          address: {
            street: event.location.street,
            city: event.location.city,
            region: event.location.region,
          },
        }
      : undefined,
    offers: event.priceText
      ? [{ price: event.priceText, priceCurrency: 'USD', url: event.eventUrl ?? undefined }]
      : event.isFree
        ? [{ price: 0, priceCurrency: 'USD', url: event.eventUrl ?? undefined }]
        : undefined,
    isAccessibleForFree: event.isFree,
    performers: event.performers,
  }
}
