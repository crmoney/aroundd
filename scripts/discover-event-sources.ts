import 'dotenv/config'
import dns from 'node:dns/promises'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import ipaddr from 'ipaddr.js'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  extractIndieCommerceDetailUrls,
  isIndieCommerceEventList,
} from '../api/_lib/indieCommerce.js'
import {
  isBookmanagerSiteHtml,
  parseBookmanagerStoreConfig,
} from '../api/_lib/bookmanager.js'
import {
  classifyNetworkError,
  formatFetchErrorNote,
  httpFailureReason,
  resolveFetchFailure,
} from '../api/_lib/fetchErrors.js'
import { fetchWithHostPolicies } from '../api/_lib/hostFetch.js'
import {
  FETCH_TIMEOUT_MS,
  MAX_BODY_BYTES,
  MAX_REDIRECTS,
  MAX_URL_LENGTH,
  parseEventsFromHtml,
  readEventsFromUrl,
  RobotsCache,
  USER_AGENT,
  validatePublicUrl,
} from '../api/_lib/eventReader.js'
import { hostnameFromSourceUrl } from '../api/_lib/eventSync.js'
import {
  normalizeEventSourceUrlKey,
  normalizeShopWebsite,
  normalizeWebsiteHost,
} from '../api/_lib/websiteHost.js'
import { getServiceSupabase } from '../api/_lib/supabaseAdmin.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const OUTPUT_DIR = path.join(__dirname, 'output')
const REPORT_PATH = path.join(OUTPUT_DIR, 'event-discovery-report.csv')
const CACHE_PATH = path.join(OUTPUT_DIR, 'discovery-cache.json')

const DISCOVERY_FETCH_MS = 10_000
const PARALLEL_SHOPS = 6
const HOMEPAGE_SNIPPET_MAX = 400_000
const SUPABASE_PAGE_SIZE = 1000
const PROGRESS_EVERY = 50

const SHOP_TYPE_ORDER = ['bookstore', 'books_records', 'record_store'] as const

const NON_SHOP_SITE_SUFFIXES = [
  'bookshop.org',
  'biblio.com',
  'abebooks.com',
  'amazon.com',
  'etsy.com',
  'ebay.com',
  'discogs.com',
  'linktr.ee',
  'instagram.com',
  'facebook.com',
  'tiktok.com',
] as const

type WebsiteHostPlan = {
  primaryShopId: string
  primaryShopName: string
  siblingNames: string[]
}

type ShopRow = {
  id: string
  name: string
  city: string | null
  state: string | null
  website: string | null
  shop_type: string
}

type CacheEntry = {
  checkedAt: string
  platform: string
  detectedPlatform: string
  httpStatus: number | null
  errorReason: string | null
  candidateUrl: string | null
  upcomingFound: number
  note: string
  homepageFinalUrl?: string
  homepageHtmlSnippet?: string
}

type DiscoveryCache = {
  version: 2
  entries: Record<string, CacheEntry>
}

type ReportRow = {
  shop: string
  city: string
  state: string
  website: string
  platform: string
  detectedPlatform: string
  httpStatus: string
  candidateUrl: string
  upcomingFound: number
  note: string
  shopId: string
  hasError: boolean
}

type SummaryCounts = {
  shopsChecked: number
  indieCommerce: number
  eventbrite: number
  jsonLd: number
  nothingFound: number
  notShopSite: number
  sharedWebsite: number
  errors: number
}

type FetchHtmlResult = {
  status: 'ok' | 'error'
  httpStatus: number | null
  body: string
  finalUrl: string
  note: string
  errorReason: string | null
  responseHeaders: Record<string, string>
}

function parseArgs(argv: string[]): { dryRun: boolean; apply: boolean; limit: number | null } {
  let dryRun = true
  let apply = false
  let limit: number | null = null

  for (const arg of argv) {
    if (arg === '--apply') {
      apply = true
      dryRun = false
    } else if (arg === '--dry-run') {
      dryRun = true
      apply = false
    } else if (arg.startsWith('--limit=')) {
      const n = Number.parseInt(arg.slice('--limit='.length), 10)
      if (Number.isFinite(n) && n > 0) limit = n
    }
  }

  const limitIndex = argv.indexOf('--limit')
  if (limitIndex >= 0 && argv[limitIndex + 1]) {
    const n = Number.parseInt(argv[limitIndex + 1], 10)
    if (Number.isFinite(n) && n > 0) limit = n
  }

  return { dryRun, apply, limit }
}

function normalizeWebsite(raw: string | null | undefined): string | null {
  return normalizeShopWebsite(raw)
}

function hostMatchesSuffix(hostname: string, suffix: string): boolean {
  const host = hostname.toLowerCase()
  return host === suffix || host.endsWith(`.${suffix}`)
}

function isNonShopWebsite(website: string): boolean {
  try {
    const host = new URL(website).hostname
    return NON_SHOP_SITE_SUFFIXES.some((suffix) => hostMatchesSuffix(host, suffix))
  } catch {
    return true
  }
}

function pickPrimaryShopInHostGroup(group: ShopRow[]): ShopRow {
  return [...group].sort((a, b) => {
    const rank = shopTypeRank(a.shop_type) - shopTypeRank(b.shop_type)
    if (rank !== 0) return rank
    return (a.name ?? '').localeCompare(b.name ?? '')
  })[0]
}

function buildWebsiteHostPlan(shops: ShopRow[]): Map<string, WebsiteHostPlan> {
  const byHost = new Map<string, ShopRow[]>()
  for (const shop of shops) {
    const website = normalizeWebsite(shop.website)
    if (!website) continue
    const host = normalizeWebsiteHost(website)
    if (!host) continue
    const group = byHost.get(host) ?? []
    group.push(shop)
    byHost.set(host, group)
  }

  const plan = new Map<string, WebsiteHostPlan>()
  for (const [host, group] of byHost) {
    if (group.length <= 1) continue
    const primary = pickPrimaryShopInHostGroup(group)
    const siblings = group.filter((row) => row.id !== primary.id)
    plan.set(host, {
      primaryShopId: primary.id,
      primaryShopName: primary.name,
      siblingNames: siblings.map((row) => row.name),
    })
  }
  return plan
}

function appendSharedWebsiteNote(note: string, siblingNames: string[]): string {
  if (!siblingNames.length) return note
  const shared = `shared_website: ${siblingNames.join(', ')}`
  return note ? `${note}; ${shared}` : shared
}

function shopTypeRank(shopType: string): number {
  const index = SHOP_TYPE_ORDER.indexOf(shopType as (typeof SHOP_TYPE_ORDER)[number])
  return index === -1 ? 99 : index
}

function csvEscape(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`
  }
  return value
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

  for (const entry of addresses) {
    if (isBlockedIpAddress(entry.address)) {
      throw new Error('blocked_url')
    }
  }
}

async function readDiscoveryBody(response: Response): Promise<string> {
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

  const merged = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    merged.set(chunk, offset)
    offset += chunk.byteLength
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(merged)
}

function headersToRecord(headers: Headers): Record<string, string> {
  const out: Record<string, string> = {}
  headers.forEach((value, key) => {
    out[key.toLowerCase()] = value
  })
  return out
}

async function fetchHtml(
  robots: RobotsCache,
  rawUrl: string,
  checkRobots: boolean,
): Promise<FetchHtmlResult> {
  if (rawUrl.length > MAX_URL_LENGTH) {
    return {
      status: 'error',
      httpStatus: null,
      body: '',
      finalUrl: rawUrl,
      note: formatFetchErrorNote(null, 'blocked_url'),
      errorReason: 'blocked_url',
      responseHeaders: {},
    }
  }

  let startUrl: URL
  try {
    startUrl = validatePublicUrl(rawUrl)
  } catch {
    return {
      status: 'error',
      httpStatus: null,
      body: '',
      finalUrl: rawUrl,
      note: formatFetchErrorNote(null, 'blocked_url'),
      errorReason: 'blocked_url',
      responseHeaders: {},
    }
  }

  try {
    if (checkRobots) await robots.assertAllowed(startUrl)
  } catch (err) {
    const reason = err instanceof Error && err.message === 'robots_disallowed' ? 'robots_disallowed' : 'blocked_url'
    return {
      status: 'error',
      httpStatus: null,
      body: '',
      finalUrl: rawUrl,
      note: formatFetchErrorNote(null, reason),
      errorReason: reason,
      responseHeaders: {},
    }
  }

  let current = startUrl

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    try {
      await assertHostnameAllowed(current.hostname)
    } catch (err) {
      const reason = classifyNetworkError(err)
      return {
        status: 'error',
        httpStatus: null,
        body: '',
        finalUrl: current.toString(),
        note: formatFetchErrorNote(null, reason),
        errorReason: reason,
        responseHeaders: {},
      }
    }

    let response: Response
    try {
      response = await fetchWithHostPolicies(
        current,
        {
          method: 'GET',
          redirect: 'manual',
          headers: { Accept: 'text/html,application/xhtml+xml', 'User-Agent': USER_AGENT },
        },
        DISCOVERY_FETCH_MS,
      )
    } catch (err) {
      const reason = classifyNetworkError(err)
      return {
        status: 'error',
        httpStatus: null,
        body: '',
        finalUrl: current.toString(),
        note: formatFetchErrorNote(null, reason),
        errorReason: reason,
        responseHeaders: {},
      }
    }

    const responseHeaders = headersToRecord(response.headers)

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location')
      if (!location || hop >= MAX_REDIRECTS) {
        const reason = httpFailureReason(response.status)
        return {
          status: 'error',
          httpStatus: response.status,
          body: '',
          finalUrl: current.toString(),
          note: formatFetchErrorNote(response.status, reason),
          errorReason: reason,
          responseHeaders,
        }
      }
      current = new URL(location, current)
      continue
    }

    if (!response.ok) {
      const reason = httpFailureReason(response.status)
      return {
        status: 'error',
        httpStatus: response.status,
        body: '',
        finalUrl: current.toString(),
        note: formatFetchErrorNote(response.status, reason),
        errorReason: reason,
        responseHeaders,
      }
    }

    const contentType = (response.headers.get('content-type') ?? '').toLowerCase()
    let body: string
    try {
      body = await readDiscoveryBody(response)
    } catch (err) {
      const reason = err instanceof Error && err.message === 'too_large' ? 'too_large' : 'fetch_failed'
      return {
        status: 'error',
        httpStatus: response.status,
        body: '',
        finalUrl: current.toString(),
        note: formatFetchErrorNote(response.status, reason),
        errorReason: reason,
        responseHeaders,
      }
    }

    if (!contentType.includes('text/html') && !contentType.includes('application/xhtml')) {
      return {
        status: 'error',
        httpStatus: response.status,
        body: '',
        finalUrl: current.toString(),
        note: formatFetchErrorNote(response.status, 'not_html'),
        errorReason: 'not_html',
        responseHeaders,
      }
    }

    return {
      status: 'ok',
      httpStatus: response.status,
      body,
      finalUrl: current.toString(),
      note: '',
      errorReason: null,
      responseHeaders,
    }
  }

  return {
    status: 'error',
    httpStatus: null,
    body: '',
    finalUrl: rawUrl,
    note: formatFetchErrorNote(null, 'fetch_failed'),
    errorReason: 'fetch_failed',
    responseHeaders: {},
  }
}

function readGeneratorMeta(html: string): string | null {
  const patterns = [
    /<meta[^>]+name=["']generator["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+name=["']generator["']/i,
  ]
  for (const pattern of patterns) {
    const match = html.match(pattern)
    if (match?.[1]?.trim()) return match[1].trim()
  }
  return null
}

function isBookshopOrgOnlyHomepage(html: string, pageUrl: string): boolean {
  const origin = new URL(pageUrl).origin
  const hrefs = [...html.matchAll(/href=["']([^"']+)["']/gi)].map((m) => m[1]?.trim()).filter(Boolean)
  let sawExternal = false
  let sawNonBookshop = false

  for (const href of hrefs) {
    if (href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('tel:')) continue
    let absolute: URL
    try {
      absolute = new URL(href, pageUrl)
    } catch {
      continue
    }
    if (absolute.origin === origin) continue
    if (!/^https?:$/i.test(absolute.protocol)) continue

    sawExternal = true
    const host = absolute.hostname.toLowerCase()
    const isBookshop =
      host === 'bookshop.org' ||
      host.endsWith('.bookshop.org') ||
      host === 'us.bookshop.org' ||
      host.endsWith('.us.bookshop.org')
    if (!isBookshop) {
      sawNonBookshop = true
      break
    }
  }

  return sawExternal && !sawNonBookshop
}

function detectSitePlatform(html: string, responseHeaders: Record<string, string> = {}): string {
  const platforms = new Set<string>()
  const lower = html.toLowerCase()

  const generator = readGeneratorMeta(html)
  if (generator) {
    const gen = generator.toLowerCase()
    if (gen.includes('wordpress')) platforms.add('wordpress')
    if (gen.includes('drupal')) platforms.add('drupal')
    if (gen.includes('wix')) platforms.add('wix')
    if (gen.includes('squarespace')) platforms.add('squarespace')
    if (gen.includes('shopify')) platforms.add('shopify')
    if (gen.includes('weebly')) platforms.add('weebly')
    if (gen.includes('godaddy')) platforms.add('godaddy')
  }

  if (lower.includes('indiecommerce') || lower.includes('aba-header') || lower.includes('view-indiecommerce')) {
    platforms.add('indiecommerce')
  }
  if (lower.includes('bookmanager.com')) {
    platforms.add('bookmanager')
  }
  if (lower.includes('tribe-events') || lower.includes('the events calendar')) {
    platforms.add('tribe_events')
  }
  if (lower.includes('static1.squarespace.com') || lower.includes('squarespace.com')) {
    platforms.add('squarespace')
  }
  if (lower.includes('cdn.shopify.com') || lower.includes('myshopify.com')) {
    platforms.add('shopify')
  }
  if (
    lower.includes('wixstatic.com') ||
    lower.includes('wix.com') ||
    Object.keys(responseHeaders).some((key) => key.startsWith('x-wix-'))
  ) {
    platforms.add('wix')
  }
  if (lower.includes('/wp-content/') || lower.includes('wp-includes')) {
    platforms.add('wordpress')
  }
  if (lower.includes('weebly.com') || lower.includes('editmysite.com')) {
    platforms.add('weebly')
  }
  if (
    lower.includes('godaddy.com') ||
    lower.includes('wsimg.com') ||
    lower.includes('secureserver.net')
  ) {
    platforms.add('godaddy')
  }

  return [...platforms].join('|') || 'unknown'
}

function isPastEvent(startIso: string, endIso?: string): boolean {
  const end = endIso ? new Date(endIso).getTime() : new Date(startIso).getTime()
  return end < Date.now()
}

function countUpcomingFromFacts(events: Awaited<ReturnType<typeof readEventsFromUrl>>['events']): number {
  return events.filter((event) => !isPastEvent(event.startDate, event.endDate)).length
}

function detectIndieCommerceHomepage(html: string): boolean {
  const lower = html.toLowerCase()
  return (
    lower.includes('aba-header') ||
    lower.includes('indiecommerce') ||
    /\/event\/\d{4}-\d{2}-\d{2}\//.test(html) ||
    html.includes('/events/calendar')
  )
}

function extractEventbriteOrganizerUrls(html: string, baseUrl: string): string[] {
  const pattern = /https?:\/\/(?:www\.)?eventbrite\.com\/o\/[a-z0-9-]+-\d+/gi
  const fromRegex = [...html.matchAll(pattern)].map((match) => match[0].split('?')[0] ?? match[0])
  const urls = new Set<string>(fromRegex)

  for (const href of html.matchAll(/href="(\/o\/[^"]+)"/gi)) {
    try {
      const absolute = new URL(href[1], baseUrl).toString().split('?')[0]
      if (/eventbrite\.com\/o\//i.test(absolute)) urls.add(absolute)
    } catch {
      // skip
    }
  }

  return [...urls]
}

function hasEventDetailLinks(html: string, baseUrl: string): boolean {
  return extractIndieCommerceDetailUrls(html, baseUrl).length > 0
}

function isEmptyIndieEventsPage(html: string): boolean {
  return isIndieCommerceEventList(html)
}

async function resolveIndieCommerceListUrl(
  robots: RobotsCache,
  origin: string,
): Promise<{ url: string | null; note: string }> {
  const candidates = [`${origin.replace(/\/+$/, '')}/events`, `${origin.replace(/\/+$/, '')}/events/calendar`]
  for (const candidate of candidates) {
    const fetched = await fetchHtml(robots, candidate, true)
    if (fetched.status !== 'ok') continue
    if (hasEventDetailLinks(fetched.body, fetched.finalUrl) || isEmptyIndieEventsPage(fetched.body)) {
      return { url: fetched.finalUrl, note: 'indiecommerce_list' }
    }
  }
  return { url: null, note: 'indiecommerce_no_list' }
}

function migrateCacheEntry(raw: Record<string, unknown>): CacheEntry {
  return {
    checkedAt: String(raw.checkedAt ?? new Date().toISOString()),
    platform: String(raw.platform ?? 'none'),
    detectedPlatform: String(raw.detectedPlatform ?? ''),
    httpStatus: typeof raw.httpStatus === 'number' ? raw.httpStatus : null,
    errorReason: raw.errorReason ? String(raw.errorReason) : null,
    candidateUrl: raw.candidateUrl ? String(raw.candidateUrl) : null,
    upcomingFound: Number(raw.upcomingFound ?? 0),
    note: String(raw.note ?? ''),
    homepageFinalUrl: raw.homepageFinalUrl ? String(raw.homepageFinalUrl) : undefined,
    homepageHtmlSnippet: raw.homepageHtmlSnippet ? String(raw.homepageHtmlSnippet) : undefined,
  }
}

async function loadCache(): Promise<DiscoveryCache> {
  try {
    const raw = await fs.readFile(CACHE_PATH, 'utf8')
    const parsed = JSON.parse(raw) as { version?: number; entries?: Record<string, Record<string, unknown>> }
    if (parsed.entries) {
      const entries: Record<string, CacheEntry> = {}
      for (const [id, entry] of Object.entries(parsed.entries)) {
        entries[id] = migrateCacheEntry(entry)
      }
      return { version: 2, entries }
    }
  } catch {
    // no cache yet
  }
  return { version: 2, entries: {} }
}

async function saveCache(cache: DiscoveryCache): Promise<void> {
  await fs.mkdir(OUTPUT_DIR, { recursive: true })
  await fs.writeFile(CACHE_PATH, JSON.stringify(cache, null, 2), 'utf8')
}

async function fetchAllSupabaseRows<T>(
  label: string,
  fetchPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<T[]> {
  const rows: T[] = []
  let from = 0

  while (true) {
    const to = from + SUPABASE_PAGE_SIZE - 1
    const { data, error } = await fetchPage(from, to)
    if (error) throw error

    const page = data ?? []
    rows.push(...page)

    if (page.length < SUPABASE_PAGE_SIZE) break
    from += SUPABASE_PAGE_SIZE
  }

  console.info(`Loaded ${rows.length} ${label} row(s) from Supabase`)
  return rows
}

async function loadAllShopsWithWebsite(supabase: SupabaseClient): Promise<ShopRow[]> {
  return fetchAllSupabaseRows<ShopRow>('shops (with website)', (from, to) =>
    supabase
      .from('shops')
      .select('id, name, city, state, website, shop_type')
      .not('website', 'is', null)
      .order('id', { ascending: true })
      .range(from, to),
  )
}

async function loadEligibleDiscoveryShops(
  supabase: SupabaseClient,
  shopRows: ShopRow[],
): Promise<ShopRow[]> {
  const sourceRows = await fetchAllSupabaseRows<{ shop_id: string }>('shop_event_sources', (from, to) =>
    supabase
      .from('shop_event_sources')
      .select('shop_id')
      .order('shop_id', { ascending: true })
      .range(from, to),
  )

  const shopsWithSource = new Set(sourceRows.map((row) => row.shop_id))

  const eligible = shopRows
    .filter((shop) => {
      const website = normalizeWebsite(shop.website)
      if (!website) return false
      if (shopsWithSource.has(shop.id)) return false
      return SHOP_TYPE_ORDER.includes(shop.shop_type as (typeof SHOP_TYPE_ORDER)[number])
    })
    .sort((a, b) => {
      const rank = shopTypeRank(a.shop_type) - shopTypeRank(b.shop_type)
      if (rank !== 0) return rank
      return (a.name ?? '').localeCompare(b.name ?? '')
    })

  console.info(`Eligible for discovery: ${eligible.length} shop(s)`)
  return eligible
}

function legacyReasonFromNote(note: string): string {
  if (note.includes('robots_disallowed')) return 'robots_disallowed'
  if (note.includes('blocked_url')) return 'blocked_url'
  if (note.includes('timeout')) return 'timeout'
  if (note.includes('dns_not_found')) return 'dns_not_found'
  if (note.includes('tls_error')) return 'tls_error'
  const httpMatch = note.match(/http_(\d{3})/)
  if (httpMatch) return `http_${httpMatch[1]}`
  return 'fetch_failed'
}

async function ensureDetectedPlatform(
  shop: ShopRow,
  cached: CacheEntry,
  robots: RobotsCache,
  website: string,
): Promise<CacheEntry> {
  if (cached.detectedPlatform && cached.httpStatus != null) {
    return cached
  }

  if (cached.homepageHtmlSnippet) {
    const detectedPlatform = detectSitePlatform(cached.homepageHtmlSnippet)
    if (isBookshopOrgOnlyHomepage(cached.homepageHtmlSnippet, cached.homepageFinalUrl ?? website)) {
      const merged = detectedPlatform === 'unknown' ? 'bookshop_org_only' : `${detectedPlatform}|bookshop_org_only`
      return { ...cached, detectedPlatform: merged, httpStatus: cached.httpStatus ?? 200 }
    }
    return { ...cached, detectedPlatform, httpStatus: cached.httpStatus ?? 200 }
  }

  const fetchUrl = cached.homepageFinalUrl ?? website
  const homepage = await fetchHtml(robots, fetchUrl, true)
  if (homepage.status === 'ok') {
    let detectedPlatform = detectSitePlatform(homepage.body, homepage.responseHeaders)
    if (isBookshopOrgOnlyHomepage(homepage.body, homepage.finalUrl)) {
      detectedPlatform =
        detectedPlatform === 'unknown' ? 'bookshop_org_only' : `${detectedPlatform}|bookshop_org_only`
    }
    return {
      ...cached,
      detectedPlatform,
      httpStatus: homepage.httpStatus,
      homepageFinalUrl: homepage.finalUrl,
      homepageHtmlSnippet: homepage.body.slice(0, HOMEPAGE_SNIPPET_MAX),
      errorReason: null,
    }
  }

  return {
    ...cached,
    httpStatus: homepage.httpStatus,
    errorReason: homepage.errorReason,
    note: homepage.note,
    detectedPlatform: cached.detectedPlatform || 'unknown',
  }
}

function rowFromCache(base: ReportRow, cached: CacheEntry, fromCacheLabel: boolean): ReportRow {
  let note = cached.note
  if (cached.platform === 'error') {
    note = formatFetchErrorNote(
      cached.httpStatus,
      cached.errorReason ?? legacyReasonFromNote(cached.note),
    )
  } else if (note && fromCacheLabel) {
    note = `${note} (cached)`
  }

  const hasError =
    cached.platform === 'error' ||
    cached.platform === 'skipped' ||
    Boolean(cached.errorReason) ||
    note.includes('reader:')

  return {
    ...base,
    platform: cached.platform,
    detectedPlatform: cached.detectedPlatform || 'unknown',
    httpStatus: cached.httpStatus != null ? String(cached.httpStatus) : '',
    candidateUrl: cached.candidateUrl ?? '',
    upcomingFound: cached.upcomingFound,
    note,
    hasError,
  }
}

function cacheNonShopSite(shopId: string, cache: DiscoveryCache): CacheEntry {
  const entry: CacheEntry = {
    checkedAt: new Date().toISOString(),
    platform: 'skipped',
    detectedPlatform: 'unknown',
    httpStatus: null,
    errorReason: null,
    candidateUrl: null,
    upcomingFound: 0,
    note: 'not_shop_site',
  }
  cache.entries[shopId] = entry
  return entry
}

function cacheSharedWebsiteSecondary(
  shopId: string,
  primaryShopName: string,
  cache: DiscoveryCache,
): CacheEntry {
  const entry: CacheEntry = {
    checkedAt: new Date().toISOString(),
    platform: 'skipped',
    detectedPlatform: 'unknown',
    httpStatus: null,
    errorReason: null,
    candidateUrl: null,
    upcomingFound: 0,
    note: `shared_website: ${primaryShopName}`,
  }
  cache.entries[shopId] = entry
  return entry
}

async function discoverShop(
  shop: ShopRow,
  robots: RobotsCache,
  cache: DiscoveryCache,
  hostPlan: Map<string, WebsiteHostPlan>,
): Promise<ReportRow> {
  const website = normalizeWebsite(shop.website)
  const base: ReportRow = {
    shop: shop.name,
    city: shop.city ?? '',
    state: shop.state ?? '',
    website: website ?? '',
    platform: 'none',
    detectedPlatform: 'unknown',
    httpStatus: '',
    candidateUrl: '',
    upcomingFound: 0,
    note: '',
    shopId: shop.id,
    hasError: false,
  }

  if (!website) {
    return { ...base, note: formatFetchErrorNote(null, 'blocked_url'), hasError: true }
  }

  if (isNonShopWebsite(website)) {
    const entry = cacheNonShopSite(shop.id, cache)
    return rowFromCache(base, entry, false)
  }

  const host = hostnameFromSourceUrl(website)
  const plan = host ? hostPlan.get(host) : undefined
  if (plan && plan.primaryShopId !== shop.id) {
    const entry = cacheSharedWebsiteSecondary(shop.id, plan.primaryShopName, cache)
    return rowFromCache(base, entry, false)
  }

  const cached = cache.entries[shop.id]
  if (cached) {
    const enriched = await ensureDetectedPlatform(shop, cached, robots, website)
    cache.entries[shop.id] = enriched
    return rowFromCache(base, enriched, true)
  }

  const homepage = await fetchHtml(robots, website, true)
  if (homepage.status !== 'ok') {
    cache.entries[shop.id] = {
      checkedAt: new Date().toISOString(),
      platform: 'error',
      detectedPlatform: 'unknown',
      httpStatus: homepage.httpStatus,
      errorReason: homepage.errorReason,
      candidateUrl: null,
      upcomingFound: 0,
      note: homepage.note,
    }
    return rowFromCache(base, cache.entries[shop.id], false)
  }

  let detectedPlatform = detectSitePlatform(homepage.body, homepage.responseHeaders)
  if (isBookshopOrgOnlyHomepage(homepage.body, homepage.finalUrl)) {
    detectedPlatform =
      detectedPlatform === 'unknown' ? 'bookshop_org_only' : `${detectedPlatform}|bookshop_org_only`
  }

  let platform = 'none'
  let candidateUrl: string | null = null
  let note = ''

  const homepageEvents = parseEventsFromHtml(homepage.body, homepage.finalUrl)
  if (homepageEvents.length > 0) {
    platform = 'json_ld'
    candidateUrl = homepage.finalUrl
    note = 'homepage_json_ld'
  }

  const eventbriteUrls = extractEventbriteOrganizerUrls(homepage.body, homepage.finalUrl)
  if (!candidateUrl && eventbriteUrls[0]) {
    platform = 'eventbrite'
    candidateUrl = eventbriteUrls[0]
    note = 'homepage_eventbrite_link'
  }

  if (!candidateUrl && isBookmanagerSiteHtml(homepage.body)) {
    const cfg = parseBookmanagerStoreConfig(homepage.body, homepage.finalUrl)
    if (cfg) {
      platform = 'bookmanager'
      candidateUrl = `${cfg.publicOrigin.replace(/\/+$/, '')}/events`
      note = 'bookmanager_events'
    }
  }

  if (!candidateUrl && detectIndieCommerceHomepage(homepage.body)) {
    platform = 'indiecommerce'
    const origin = new URL(homepage.finalUrl).origin
    const list = await resolveIndieCommerceListUrl(robots, origin)
    candidateUrl = list.url
    note = list.note
  }

  if (!candidateUrl) {
    const eventsPath = `${new URL(homepage.finalUrl).origin}/events`
    const eventsPage = await fetchHtml(robots, eventsPath, true)
    if (eventsPage.status === 'ok') {
      const eventsOnPage = parseEventsFromHtml(eventsPage.body, eventsPage.finalUrl)
      if (eventsOnPage.length > 0) {
        platform = 'json_ld'
        candidateUrl = eventsPage.finalUrl
        note = 'events_page_json_ld'
      }
    }
  }

  let upcomingFound = 0
  let readerErrorReason: string | null = null
  if (candidateUrl) {
    try {
      const { events } = await readEventsFromUrl(candidateUrl, {
        robots,
        checkRobots: true,
        shopTimezone: 'America/New_York',
      })
      upcomingFound = countUpcomingFromFacts(events)
    } catch (err) {
      const { reason, note: readerNote } = resolveFetchFailure(err)
      readerErrorReason = reason
      note = note ? `${note}; reader:${readerNote}` : `reader:${readerNote}`
    }
  } else {
    note = note || 'nothing_found'
  }

  if (!candidateUrl && platform === 'none') {
    note = 'nothing_found'
  }

  if (plan?.siblingNames.length) {
    note = appendSharedWebsiteNote(note, plan.siblingNames)
  }

  cache.entries[shop.id] = {
    checkedAt: new Date().toISOString(),
    platform,
    detectedPlatform,
    httpStatus: homepage.httpStatus,
    errorReason: readerErrorReason,
    candidateUrl,
    upcomingFound,
    note,
    homepageFinalUrl: homepage.finalUrl,
    homepageHtmlSnippet: homepage.body.slice(0, HOMEPAGE_SNIPPET_MAX),
  }

  return rowFromCache(base, cache.entries[shop.id], false)
}

function formatElapsed(seconds: number): string {
  if (seconds < 60) return `${seconds}s`
  const minutes = Math.floor(seconds / 60)
  const remainder = seconds % 60
  return `${minutes}m ${remainder}s`
}

async function runWithHostnameCap<T>(
  items: ShopRow[],
  worker: (shop: ShopRow) => Promise<T>,
  options: { onProgress?: (checked: number, total: number, elapsedMs: number) => void } = {},
): Promise<T[]> {
  const queue = [...items]
  const hostsInUse = new Set<string>()
  const inFlight = new Set<Promise<void>>()
  const results: T[] = []
  const total = items.length
  let checked = 0
  const startedAt = Date.now()

  const markProgress = (): void => {
    if (!options.onProgress) return
    if (checked === 0) return
    if (checked % PROGRESS_EVERY !== 0 && checked !== total) return
    options.onProgress(checked, total, Date.now() - startedAt)
  }

  const tryStart = (): void => {
    while (inFlight.size < PARALLEL_SHOPS && queue.length > 0) {
      const pickIndex = queue.findIndex((shop) => {
        const website = normalizeWebsite(shop.website)
        if (!website) return true
        const host = hostnameFromSourceUrl(website)
        return host && !hostsInUse.has(host)
      })
      if (pickIndex === -1) break

      const [shop] = queue.splice(pickIndex, 1)
      const website = normalizeWebsite(shop.website)
      const host = website ? hostnameFromSourceUrl(website) : `shop-${shop.id}`
      if (!host) continue

      hostsInUse.add(host)
      const job = worker(shop)
        .then((row) => {
          results.push(row)
          checked += 1
          markProgress()
        })
        .finally(() => {
          hostsInUse.delete(host)
        })

      inFlight.add(job)
      void job.finally(() => {
        inFlight.delete(job)
        tryStart()
      })
    }
  }

  tryStart()
  while (inFlight.size > 0) {
    await Promise.race(inFlight)
    tryStart()
  }

  return results
}

function summarize(rows: ReportRow[]): SummaryCounts {
  const summary: SummaryCounts = {
    shopsChecked: rows.length,
    indieCommerce: 0,
    eventbrite: 0,
    jsonLd: 0,
    nothingFound: 0,
    notShopSite: 0,
    sharedWebsite: 0,
    errors: 0,
  }

  for (const row of rows) {
    if (row.note === 'not_shop_site' || row.note.startsWith('not_shop_site')) {
      summary.notShopSite += 1
      continue
    }
    if (row.note.startsWith('shared_website:')) {
      summary.sharedWebsite += 1
      continue
    }
    if (row.platform === 'indiecommerce') summary.indieCommerce += 1
    else if (row.platform === 'eventbrite') summary.eventbrite += 1
    else if (row.platform === 'json_ld') summary.jsonLd += 1
    else if (row.platform === 'error' || row.note.includes('reason=')) {
      summary.errors += 1
    } else if (!row.candidateUrl) summary.nothingFound += 1
  }

  return summary
}

async function writeReport(rows: ReportRow[]): Promise<void> {
  await fs.mkdir(OUTPUT_DIR, { recursive: true })
  const header =
    'shop,city,state,website,platform,detected_platform,http_status,candidate_url,upcoming_found,note'
  const lines = rows.map((row) =>
    [
      csvEscape(row.shop),
      csvEscape(row.city),
      csvEscape(row.state),
      csvEscape(row.website),
      csvEscape(row.platform),
      csvEscape(row.detectedPlatform),
      csvEscape(row.httpStatus),
      csvEscape(row.candidateUrl),
      String(row.upcomingFound),
      csvEscape(row.note),
    ].join(','),
  )
  await fs.writeFile(REPORT_PATH, [header, ...lines].join('\n') + '\n', 'utf8')
}

async function loadExistingEventSourceUrlOwners(
  supabase: SupabaseClient,
): Promise<Map<string, string>> {
  const rows = await fetchAllSupabaseRows<{ shop_id: string; url: string }>(
    'shop_event_sources (urls)',
    (from, to) =>
      supabase
        .from('shop_event_sources')
        .select('shop_id, url')
        .order('id', { ascending: true })
        .range(from, to),
  )

  const owners = new Map<string, string>()
  for (const row of rows) {
    const key = normalizeEventSourceUrlKey(row.url)
    if (!key || owners.has(key)) continue
    owners.set(key, row.shop_id)
  }
  return owners
}

async function applyCandidates(supabase: SupabaseClient, rows: ReportRow[]): Promise<number> {
  const urlOwners = await loadExistingEventSourceUrlOwners(supabase)
  let added = 0
  let skippedDuplicateUrl = 0

  for (const row of rows) {
    if (!row.candidateUrl?.trim() || row.hasError) continue

    const urlKey = normalizeEventSourceUrlKey(row.candidateUrl)
    const ownerShopId = urlKey ? urlOwners.get(urlKey) : undefined
    if (ownerShopId && ownerShopId !== row.shopId) {
      skippedDuplicateUrl += 1
      continue
    }

    const { error } = await supabase.from('shop_event_sources').insert({
      shop_id: row.shopId,
      url: row.candidateUrl.slice(0, 500),
      active: true,
    })
    if (error) {
      if (error.code === '23505') continue
      console.error(`Failed to insert source for ${row.shop}:`, error.message)
      continue
    }
    if (urlKey) urlOwners.set(urlKey, row.shopId)
    added += 1
  }

  if (skippedDuplicateUrl > 0) {
    console.info(
      `Skipped ${skippedDuplicateUrl} candidate(s) whose normalized URL already exists for another shop`,
    )
  }
  return added
}

async function main(): Promise<void> {
  const { dryRun, apply, limit } = parseArgs(process.argv.slice(2))
  const supabase = getServiceSupabase()
  const robots = new RobotsCache()
  const cache = await loadCache()

  const allWithWebsite = await loadAllShopsWithWebsite(supabase)
  const hostPlan = buildWebsiteHostPlan(allWithWebsite)
  let shops = await loadEligibleDiscoveryShops(supabase, allWithWebsite)
  if (limit != null) shops = shops.slice(0, limit)

  console.info(`Discovering event sources for ${shops.length} shop(s) (${dryRun ? 'dry-run' : 'apply'})`)
  console.info(`User-Agent: ${USER_AGENT}; fetch timeout: ${DISCOVERY_FETCH_MS}ms (default reader: ${FETCH_TIMEOUT_MS}ms)`)

  const rows = await runWithHostnameCap(
    shops,
    (shop) => discoverShop(shop, robots, cache, hostPlan),
    {
      onProgress: (checked, total, elapsedMs) => {
        const elapsed = formatElapsed(Math.round(elapsedMs / 1000))
        console.info(`Progress: ${checked} / ${total} shops (${elapsed} elapsed)`)
      },
    },
  )

  await saveCache(cache)
  await writeReport(rows)

  const summary = summarize(rows)
  console.info('Discovery summary:', summary)
  console.info(`Report: ${REPORT_PATH}`)

  if (apply) {
    const added = await applyCandidates(supabase, rows)
    console.info(`Inserted ${added} new shop_event_sources row(s)`)
  }
}

main().catch((error) => {
  console.error('Discovery failed:', error instanceof Error ? error.message : error)
  process.exitCode = 1
})
