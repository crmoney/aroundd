import dns from 'node:dns/promises'
import ipaddr from 'ipaddr.js'
import ical from 'node-ical'
import { parse as parseHtml } from 'node-html-parser'
import {
  formatNumericPriceText,
  sanitizeAutoEventPerformers,
  stripImportedEventTitle,
} from './eventNormalize.js'
import { isBookmanagerSiteHtml, readBookmanagerEvents } from './bookmanager.js'
import { classifyNetworkError, httpFailureReason } from './fetchErrors.js'
import { fetchWithHostPolicies } from './hostFetch.js'
import {
  dedupeParsedEvents,
  extractIndieCommerceDetailUrls,
  extractIndieCommerceNextListUrl,
  isIndieCommerceEventList,
  parseIndieCommerceDetailPerformers,
  parseIndieCommerceListEvents,
} from './indieCommerce.js'

export const MAX_REQUESTS_PER_SOURCE = 21
/** Detail-page fetches per source read (new events + refetch when list data has no performers). */
export const MAX_NEW_DETAIL_PAGES_PER_RUN = 10
/** Nightly sync: detail fetches for new (not yet in DB) events only. */
export const MAX_SYNC_NEW_EVENT_DETAIL_FETCHES = 15

export const USER_AGENT = 'Mozilla/5.0 (compatible; AttycBot/1.0; +https://attyc.co)'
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
  }
  isFree: boolean
  priceText: string | null
  performers: string[]
  eventUrl: string | null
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
  attycBot: AgentRules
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
  const parsed: ParsedRobots = { star: emptyRules(), attycBot: emptyRules() }
  try {
    const robotsUrl = new URL('/robots.txt', origin)
    const { body } = await fetchUrlContent(
      robotsUrl,
      'text/plain,text/html,application/xhtml+xml',
    )
    let agent: 'star' | 'attycBot' | null = null
    for (const line of body.split('\n')) {
      const trimmed = line.split('#')[0]?.trim() ?? ''
      if (!trimmed) continue
      const agentMatch = /^user-agent:\s*(.+)$/i.exec(trimmed)
      if (agentMatch) {
        const name = agentMatch[1].trim().toLowerCase()
        if (name === '*') agent = 'star'
        else if (name === 'attycbot' || USER_AGENT.toLowerCase().includes(name)) agent = 'attycBot'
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
  const disallow = [...rules.star.disallow, ...rules.attycBot.disallow]
  const allow = [...rules.star.allow, ...rules.attycBot.allow]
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

function mapJsonLdEvent(event: JsonObject, pageUrl: string): ParsedEventFact | null {
  const title = readString(event.name)
  const startDate = readString(event.startDate)
  if (!title || !startDate) return null

  const offers = readOffers(event)
  const offer = offers[0]
  const priceRaw = formatNumericPriceText(offer?.price)
  const isFree =
    event.isAccessibleForFree === true ||
    event.isAccessibleForFree === 'true' ||
    (priceRaw != null && Number.parseFloat(priceRaw) === 0)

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
    endDate: readString(event.endDate),
    cancelled: isCancelledStatus(readString(event.eventStatus)),
    location,
    isFree,
    priceText: isFree ? null : priceRaw,
    performers: readPerformers(event),
    eventUrl: readString(event.url) ?? pageUrl,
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

export function parseEventsFromHtml(html: string, pageUrl: string): ParsedEventFact[] {
  const facts = parseJsonLdEvents(html, pageUrl)
  const indiePerformers = parseIndieCommerceDetailPerformers(html)
  if (indiePerformers.length === 0) return facts
  if (facts[0]) {
    facts[0].performers = [...new Set([...facts[0].performers, ...indiePerformers])]
    return facts
  }
  return facts
}

function parseJsonLdEvents(html: string, pageUrl: string): ParsedEventFact[] {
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
    const mapped = mapJsonLdEvent(obj, pageUrl)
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

function parseIcsEvents(text: string): ParsedEventFact[] {
  const parsed = ical.sync.parseICS(text)
  const facts: ParsedEventFact[] = []

  for (const key of Object.keys(parsed)) {
    const entry = parsed[key]
    if (!entry || entry.type !== 'VEVENT') continue
    const summary = entry.summary
    const title =
      typeof summary === 'string'
        ? summary.trim()
        : summary && typeof summary === 'object' && 'val' in summary
          ? String((summary as { val: string }).val).trim()
          : ''
    const startDate = icalDateToIso(entry.start)
    if (!title || !startDate) continue
    const endDate = icalDateToIso(entry.end)
    const cancelled = (entry.status ?? '').toUpperCase() === 'CANCELLED'
    facts.push({
      title: stripImportedEventTitle(title),
      startDate,
      endDate,
      cancelled,
      isFree: true,
      priceText: null,
      performers: [],
      eventUrl: readString(entry.url) ?? null,
    })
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

export type ReadEventsOptions = {
  robots?: RobotsCache
  checkRobots?: boolean
  shopTimezone?: string
  /** Stored external_id values for this shop — skips detail fetches for known IndieCommerce links */
  knownExternalIds?: Set<string>
  /**
   * Nightly sync: skip detail fetches for events already in DB (names go through people refill).
   * Still fetches detail pages for new events when the list row is not enough (e.g. IndieCommerce pricing).
   */
  listOnly?: boolean
  /** @internal shared fetch budget for fan-out reads */
  _session?: ReadSession
}

type ReadSession = {
  robots: RobotsCache
  checkRobots: boolean
  shopTimezone: string
  knownExternalIds: Set<string>
  listOnly: boolean
  requestsUsed: number
  detailFetchWarnings: number
}

const HTML_ACCEPT = 'text/html,application/xhtml+xml,text/calendar,text/plain'

function normalizeStoredExternalId(value: string): string {
  return value.trim().slice(0, 300)
}

function createReadSession(options: ReadEventsOptions): ReadSession {
  return (
    options._session ?? {
      robots: options.robots ?? new RobotsCache(),
      checkRobots: options.checkRobots !== false,
      shopTimezone: options.shopTimezone ?? 'America/New_York',
      knownExternalIds: options.knownExternalIds ?? new Set<string>(),
      listOnly: options.listOnly === true,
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
  session.requestsUsed += 1
  if (session.checkRobots) {
    await session.robots.assertAllowed(url)
  }
  return fetchUrlContent(url, accept)
}

async function readIndieCommerceFromListPages(
  session: ReadSession,
  initialHtml: string,
  initialFinalUrl: string,
): Promise<ParsedEventFact[]> {
  const listPages: Array<{ html: string; baseUrl: string }> = [
    { html: initialHtml, baseUrl: initialFinalUrl },
  ]

  const nextListUrl = extractIndieCommerceNextListUrl(initialHtml, initialFinalUrl)
  if (nextListUrl) {
    try {
      const nextUrl = validatePublicUrl(nextListUrl)
      const nextPage = await fetchProtectedPage(session, nextUrl, HTML_ACCEPT)
      if (isHtmlContent(nextPage.contentType)) {
        listPages.push({ html: nextPage.body, baseUrl: nextPage.finalUrl })
      }
    } catch {
      // optional next month page
    }
  }

  const fromList: ParsedEventFact[] = []
  for (const page of listPages) {
    fromList.push(...parseIndieCommerceListEvents(page.html, page.baseUrl, session.shopTimezone))
  }
  const byUrl = new Map<string, ParsedEventFact>()
  for (const fact of fromList) {
    if (!fact.eventUrl) continue
    const key = normalizeStoredExternalId(fact.eventUrl)
    if (!byUrl.has(key)) byUrl.set(key, fact)
  }

  const detailCandidates: Array<{ link: string; priority: number }> = []
  for (const page of listPages) {
    for (const link of extractIndieCommerceDetailUrls(page.html, page.baseUrl)) {
      const key = normalizeStoredExternalId(link)
      const listFact = byUrl.get(key)
      const isKnown = session.knownExternalIds.has(key)
      if (session.listOnly) {
        if (isKnown) continue
        if (detailCandidates.some((entry) => entry.link === link)) continue
        detailCandidates.push({ link, priority: 0 })
        continue
      }
      const listEmpty =
        !listFact || sanitizeAutoEventPerformers(listFact.performers, '').length === 0
      if (isKnown && !listEmpty) continue
      if (detailCandidates.some((entry) => entry.link === link)) continue
      detailCandidates.push({ link, priority: isKnown ? 1 : 0 })
    }
  }

  const maxDetailFetches = session.listOnly
    ? MAX_SYNC_NEW_EVENT_DETAIL_FETCHES
    : MAX_NEW_DETAIL_PAGES_PER_RUN
  detailCandidates.sort((a, b) => a.priority - b.priority)
  const detailUrlsToFetch = detailCandidates.slice(0, maxDetailFetches).map((entry) => entry.link)

  for (const link of detailUrlsToFetch) {
    if (session.requestsUsed >= MAX_REQUESTS_PER_SOURCE) break
    try {
      const detailUrl = validatePublicUrl(link)
      const detailPage = await fetchProtectedPage(session, detailUrl, HTML_ACCEPT)
      if (!isHtmlContent(detailPage.contentType)) continue
      const fromDetail = parseJsonLdEvents(detailPage.body, detailPage.finalUrl)
      const mapped = fromDetail[0]
      if (!mapped?.eventUrl) continue
      byUrl.set(normalizeStoredExternalId(mapped.eventUrl), mapped)
    } catch {
      session.detailFetchWarnings += 1
    }
  }

  if (byUrl.size > 0) {
    return dedupeParsedEvents([...byUrl.values()])
  }

  return dedupeParsedEvents(fromList)
}

export async function readEventsFromUrl(
  rawUrl: string,
  options: ReadEventsOptions = {},
): Promise<{ events: ParsedEventFact[]; finalUrl: string; ogTitle?: string; detailFetchWarnings: number }> {
  const session = createReadSession(options)
  const startUrl = validatePublicUrl(rawUrl)

  const { body, contentType, finalUrl } = await fetchProtectedPage(session, startUrl, HTML_ACCEPT)

  if (isCalendarContent(contentType) || finalUrl.toLowerCase().endsWith('.ics')) {
    return { events: parseIcsEvents(body), finalUrl, detailFetchWarnings: session.detailFetchWarnings }
  }

  if (!isHtmlContent(contentType)) {
    throw new Error('not_html')
  }

  let events = parseJsonLdEvents(body, finalUrl)

  if (events.length === 0 && isIndieCommerceEventList(body)) {
    events = await readIndieCommerceFromListPages(session, body, finalUrl)
  }

  if (events.length === 0 && isBookmanagerSiteHtml(body)) {
    try {
      await session.robots.assertAllowed(new URL('https://api.bookmanager.com/customer/'))
    } catch {
      throw new Error('robots_disallowed')
    }
    events = await readBookmanagerEvents(body, finalUrl, session.shopTimezone, session.knownExternalIds, {
      canFetch: () => session.requestsUsed < MAX_REQUESTS_PER_SOURCE,
      markFetch: () => {
        session.requestsUsed += 1
      },
      listOnly: session.listOnly,
      maxNewDetails: session.listOnly ? MAX_SYNC_NEW_EVENT_DETAIL_FETCHES : MAX_NEW_DETAIL_PAGES_PER_RUN,
      onDetailFetchFailed: () => {
        session.detailFetchWarnings += 1
      },
    })
  }

  if (events.length === 0 && isEventbriteOrganizerUrl(finalUrl)) {
    const childLinks = extractEventbriteEventLinks(body, finalUrl)
    const childOptions: ReadEventsOptions = {
      robots: session.robots,
      checkRobots: false,
      shopTimezone: session.shopTimezone,
      knownExternalIds: session.knownExternalIds,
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
