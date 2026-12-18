/**
 * Find event pages and calendar feeds for places that don't have an event source yet.
 *
 * Usage:
 *   npx tsx scripts/discover-event-sources.ts                       # all towns, report only
 *   npx tsx scripts/discover-event-sources.ts --town savannah-ga    # one town
 *   npx tsx scripts/discover-event-sources.ts --limit 50
 *   npx tsx scripts/discover-event-sources.ts --apply               # insert found sources (auto_publish off)
 *
 * Writes scripts/output/event-source-discovery.csv. Needs SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY.
 */
import 'dotenv/config'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse as parseHtml } from 'node-html-parser'
import { isSquarespaceHtml, isTribeEventsCalendarHtml } from '../api/_lib/calendarFormats.js'
import {
  fetchUrlContent,
  readEventsFromUrl,
  RobotsCache,
  validatePublicUrl,
  type ParsedEventFact,
} from '../api/_lib/eventReader.js'
import { resolveFetchFailure } from '../api/_lib/fetchErrors.js'
import { getServiceSupabase } from '../api/_lib/supabaseAdmin.js'
import {
  normalizeEventSourceUrlKey,
  normalizeShopWebsite,
  normalizeWebsiteHost,
} from '../api/_lib/websiteHost.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const OUTPUT_DIR = path.join(__dirname, 'output')
const REPORT_PATH = path.join(OUTPUT_DIR, 'event-source-discovery.csv')

const PARALLEL_PLACES = 6
const MAX_CANDIDATES_PER_PLACE = 5
const HTML_ACCEPT = 'text/html,application/xhtml+xml,text/calendar,text/plain'

/** Websites that aren't the place's own site (social profiles, link pages, marketplaces). */
const NON_VENUE_SITE_SUFFIXES = [
  'facebook.com',
  'instagram.com',
  'tiktok.com',
  'x.com',
  'twitter.com',
  'linktr.ee',
  'yelp.com',
  'tripadvisor.com',
  'google.com',
  'goo.gl',
  'doordash.com',
  'ubereats.com',
  'grubhub.com',
  'toasttab.com',
  'opentable.com',
  'resy.com',
  'amazon.com',
  'etsy.com',
] as const

const EVENT_LINK_TEXT = /\b(events?|calendar|what'?s on|happenings|shows?|live music|concerts?|lineup|schedule)\b/i
const EVENT_LINK_PATH = /\/(events?|calendar|whats-on|happenings|shows?|live-music|concerts?|lineup|schedule)(\/|$|\?)/i

type PlaceRow = {
  id: string
  name: string
  town: string | null
  website: string | null
}

type Candidate = { url: string; kind: 'venue_page' | 'calendar_feed' }

type ReportRow = {
  placeId: string
  placeName: string
  town: string
  website: string
  sourceUrl: string
  kind: string
  platform: string
  upcoming: number
  note: string
}

function parseArgs(argv: string[]): { apply: boolean; limit: number | null; town: string | null } {
  let apply = false
  let limit: number | null = null
  let town: string | null = null
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!
    if (arg === '--apply') apply = true
    else if (arg === '--limit') limit = Number.parseInt(argv[++i] ?? '', 10) || null
    else if (arg.startsWith('--limit=')) limit = Number.parseInt(arg.slice(8), 10) || null
    else if (arg === '--town') town = argv[++i]?.trim() || null
    else if (arg.startsWith('--town=')) town = arg.slice(7).trim() || null
  }
  return { apply, limit, town }
}

function isNonVenueWebsite(website: string): boolean {
  try {
    const host = new URL(website).hostname.toLowerCase()
    return NON_VENUE_SITE_SUFFIXES.some((suffix) => host === suffix || host.endsWith(`.${suffix}`))
  } catch {
    return true
  }
}

function csvEscape(value: string | number): string {
  const text = String(value)
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

function countUpcoming(events: ParsedEventFact[]): number {
  const now = Date.now()
  return events.filter((event) => {
    const end = new Date(event.endDate ?? event.startDate).getTime()
    return Number.isFinite(end) && end >= now
  }).length
}

function detectPlatform(html: string): string {
  if (isTribeEventsCalendarHtml(html)) return 'wordpress_events_calendar'
  if (isSquarespaceHtml(html)) return 'squarespace'
  if (html.includes('application/ld+json')) return 'json_ld'
  return 'unknown'
}

/** Event pages, .ics feeds and Eventbrite organizer pages linked from the homepage. */
function findCandidates(html: string, baseUrl: string): Candidate[] {
  const root = parseHtml(html)
  const origin = new URL(baseUrl).origin
  const pages: Candidate[] = []
  const feeds: Candidate[] = []

  for (const anchor of root.querySelectorAll('a[href]')) {
    const href = anchor.getAttribute('href')?.trim()
    if (!href || href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('tel:')) continue
    let url: URL
    try {
      url = new URL(href.replace(/^webcal:\/\//i, 'https://'), baseUrl)
    } catch {
      continue
    }
    url.hash = ''
    const text = anchor.text.replace(/\s+/g, ' ').trim()

    if (/\.ics$/i.test(url.pathname) || /[?&](ical|outlook-ical)=1/i.test(url.search)) {
      feeds.push({ url: url.toString(), kind: 'calendar_feed' })
    } else if (/eventbrite\.com$/i.test(url.hostname) && /^\/o\//.test(url.pathname)) {
      pages.push({ url: url.toString().split('?')[0]!, kind: 'venue_page' })
    } else if (url.origin === origin && (EVENT_LINK_PATH.test(url.pathname) || EVENT_LINK_TEXT.test(text))) {
      pages.push({ url: url.toString(), kind: 'venue_page' })
    }
  }

  for (const guess of ['/events/', '/calendar/']) {
    pages.push({ url: new URL(guess, origin).toString(), kind: 'venue_page' })
  }

  const seen = new Set<string>()
  return [...feeds, ...pages].filter((candidate) => {
    const key = normalizeEventSourceUrlKey(candidate.url)
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

async function discoverPlace(place: PlaceRow, website: string, robots: RobotsCache): Promise<ReportRow> {
  const row: ReportRow = {
    placeId: place.id,
    placeName: place.name,
    town: place.town ?? '',
    website,
    sourceUrl: '',
    kind: '',
    platform: 'unknown',
    upcoming: 0,
    note: '',
  }

  let homepage: { body: string; finalUrl: string }
  try {
    const url = validatePublicUrl(website)
    await robots.assertAllowed(url)
    homepage = await fetchUrlContent(url, HTML_ACCEPT)
  } catch (err) {
    row.note = `homepage: ${resolveFetchFailure(err).reason}`
    return row
  }

  row.platform = detectPlatform(homepage.body)
  const tryUrl = async (url: string): Promise<number> => {
    try {
      const { events } = await readEventsFromUrl(url, { robots, checkRobots: true })
      return countUpcoming(events)
    } catch {
      return 0
    }
  }

  const homepageUpcoming = await tryUrl(homepage.finalUrl)
  if (homepageUpcoming > 0) {
    Object.assign(row, { sourceUrl: homepage.finalUrl, kind: 'venue_page', upcoming: homepageUpcoming })
    return row
  }

  for (const candidate of findCandidates(homepage.body, homepage.finalUrl).slice(0, MAX_CANDIDATES_PER_PLACE)) {
    const upcoming = await tryUrl(candidate.url)
    if (upcoming > 0) {
      Object.assign(row, { sourceUrl: candidate.url, kind: candidate.kind, upcoming })
      return row
    }
  }

  row.note = 'no readable events found'
  return row
}

async function runPool<T, R>(items: T[], size: number, worker: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = []
  let next = 0
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (next < items.length) {
        const index = next
        next += 1
        results[index] = await worker(items[index]!)
      }
    }),
  )
  return results
}

async function main(): Promise<void> {
  const { apply, limit, town } = parseArgs(process.argv.slice(2))
  const supabase = getServiceSupabase()

  let placesQuery = supabase
    .from('shops')
    .select('id, name, town, website')
    .not('website', 'is', null)
    .eq('is_archived', false)
    .eq('is_closed', false)
    .order('name')
  if (town) placesQuery = placesQuery.eq('town', town)
  const [{ data: places, error }, { data: sources, error: sourcesError }] = await Promise.all([
    placesQuery,
    supabase.from('shop_event_sources').select('shop_id, url'),
  ])
  if (error) throw error
  if (sourcesError) throw sourcesError

  const placesWithSource = new Set((sources ?? []).map((row) => row.shop_id).filter(Boolean))
  const hostsWithSource = new Set((sources ?? []).map((row) => normalizeWebsiteHost(String(row.url))))
  const seenHosts = new Set<string>()
  const queue: Array<{ place: PlaceRow; website: string }> = []

  for (const place of (places ?? []) as PlaceRow[]) {
    if (placesWithSource.has(place.id)) continue
    const website = normalizeShopWebsite(place.website)
    if (!website || isNonVenueWebsite(website)) continue
    const host = normalizeWebsiteHost(website)
    if (!host || hostsWithSource.has(host) || seenHosts.has(host)) continue
    seenHosts.add(host)
    queue.push({ place, website })
  }

  const selected = limit ? queue.slice(0, limit) : queue
  console.info(`Checking ${selected.length} place website(s)${town ? ` in ${town}` : ''}…`)

  const robots = new RobotsCache()
  let done = 0
  const rows = await runPool(selected, PARALLEL_PLACES, async ({ place, website }) => {
    const row = await discoverPlace(place, website, robots)
    done += 1
    console.info(
      `[${done}/${selected.length}] ${place.name} — ${row.sourceUrl ? `${row.upcoming} upcoming at ${row.sourceUrl}` : row.note}`,
    )
    return row
  })

  await fs.mkdir(OUTPUT_DIR, { recursive: true })
  const header = ['place_id', 'place', 'town', 'website', 'source_url', 'kind', 'platform', 'upcoming', 'note']
  const lines = rows.map((row) =>
    [row.placeId, row.placeName, row.town, row.website, row.sourceUrl, row.kind, row.platform, row.upcoming, row.note]
      .map(csvEscape)
      .join(','),
  )
  await fs.writeFile(REPORT_PATH, [header.join(','), ...lines].join('\n') + '\n', 'utf8')

  const found = rows.filter((row) => row.sourceUrl)
  console.info(`Found event sources for ${found.length} of ${rows.length} place(s). Report: ${REPORT_PATH}`)

  if (!apply) {
    console.info('Dry run. Re-run with --apply to add these as event sources (auto-publish off).')
    return
  }

  let added = 0
  for (const row of found) {
    const { error: insertError } = await supabase.from('shop_event_sources').insert({
      shop_id: row.placeId,
      town: row.town || null,
      url: row.sourceUrl,
      kind: row.kind,
      label: row.placeName,
      auto_publish: false,
      active: true,
    })
    if (insertError) {
      console.error(`Could not add ${row.sourceUrl}:`, insertError.message)
      continue
    }
    added += 1
  }
  console.info(`Added ${added} event source(s).`)
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
})
