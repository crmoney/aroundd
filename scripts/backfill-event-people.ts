/**
 * One-time backfill: structured performers for upcoming auto events, then conservative title fallback.
 *
 * Usage:
 *   npx tsx scripts/backfill-event-people.ts
 *   npx tsx scripts/backfill-event-people.ts --redo-title   # title-flagged rows only
 *
 * Requires SUPABASE_SERVICE_ROLE_KEY (via getServiceSupabase) and network access to event sources.
 * Apply migration 20251103120000_shop_events_people_from_title.sql before running updates.
 */
import 'dotenv/config'
import {
  conservativePeopleFromTitle,
  sanitizeAutoEventPerformers,
  timezoneFromShopState,
} from '../api/_lib/eventNormalize.js'
import { fetchStructuredPerformersForEventUrl } from '../api/_lib/eventPeopleFetch.js'
import { RobotsCache } from '../api/_lib/eventReader.js'
import { getServiceSupabase } from '../api/_lib/supabaseAdmin.js'
import { eventListCutoffIso, isEventPast } from '../src/lib/eventDateTime.js'

type ExampleRow = {
  title: string
  names: string[]
  source: 'structured' | 'title' | 'title-cleared'
}

type EventRow = {
  id: string
  title: string
  people: string[] | null
  people_from_title?: boolean
  event_url: string | null
  external_id: string | null
  starts_at: string
  ends_at: string | null
  shop_id: string
  shop: { name: string; state: string | null } | { name: string; state: string | null }[] | null
}

const includeRedoTitle = process.argv.includes('--redo-title')

function shopFromRow(row: EventRow): { name: string; state: string | null } {
  const raw = row.shop
  if (Array.isArray(raw)) return raw[0] ?? { name: 'Shop', state: null }
  return raw ?? { name: 'Shop', state: null }
}

function pickRandom<T>(items: T[], count: number): T[] {
  const copy = [...items]
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy.slice(0, count)
}

function pickBackfillSamples(examples: ExampleRow[], count: number): ExampleRow[] {
  const structured = examples.filter((row) => row.source === 'structured')
  const other = examples.filter((row) => row.source !== 'structured')
  const structuredCount = Math.min(30, count, structured.length)
  const structuredPick = pickRandom(structured, structuredCount)
  const otherPick = pickRandom(other, count - structuredPick.length)
  return [...structuredPick, ...otherPick]
}

const EVENT_PAGE_SIZE = 1000

async function loadAllUpcomingAutoEvents(
  supabase: ReturnType<typeof getServiceSupabase>,
  cutoff: string,
  options?: { select?: string },
): Promise<EventRow[]> {
  const select =
    options?.select ??
    'id, title, people, event_url, external_id, starts_at, ends_at, shop_id, shop:shops(name, state)'

  const all: EventRow[] = []
  let offset = 0

  while (true) {
    const { data, error } = await supabase
      .from('shop_events')
      .select(select)
      .eq('source', 'auto')
      .eq('edited_manually', false)
      .eq('status', 'published')
      .gte('starts_at', cutoff)
      .order('starts_at', { ascending: true })
      .range(offset, offset + EVENT_PAGE_SIZE - 1)

    if (error) throw new Error(error.message)
    const page = (data ?? []) as EventRow[]
    all.push(...page)
    if (page.length < EVENT_PAGE_SIZE) break
    offset += EVENT_PAGE_SIZE
  }

  return all.filter(
    (row) => !isEventPast(String(row.starts_at), (row.ends_at as string | null) ?? null),
  )
}

function detailUrlForEvent(row: EventRow): string | null {
  const fromColumn = row.event_url?.trim()
  if (fromColumn) return fromColumn
  const external = row.external_id?.trim()
  if (external?.startsWith('http')) return external
  return null
}

function titleNamesForRow(title: string, shopName: string, eventType?: string | null): string[] {
  return sanitizeAutoEventPerformers(
    conservativePeopleFromTitle(title, { eventType }),
    shopName,
  )
}

async function redoTitleFlaggedRows(
  supabase: ReturnType<typeof getServiceSupabase>,
  cutoff: string,
  examples: ExampleRow[],
): Promise<{ checked: number; titleFound: number; titleCleared: number }> {
  const { data, error } = await supabase
    .from('shop_events')
    .select('id, title, people, event_type, shop:shops(name)')
    .eq('source', 'auto')
    .eq('edited_manually', false)
    .eq('people_from_title', true)
    .gte('starts_at', cutoff)

  if (error) {
    console.error('Failed to load title-flagged events:', error.message)
    process.exitCode = 1
    return { checked: 0, titleFound: 0, titleCleared: 0 }
  }

  let checked = 0
  let titleFound = 0
  let titleCleared = 0

  for (const row of data ?? []) {
    checked += 1
    const shopRaw = row.shop as { name: string } | { name: string }[] | null
    const shopName = Array.isArray(shopRaw) ? shopRaw[0]?.name ?? '' : shopRaw?.name ?? ''
    const names = titleNamesForRow(String(row.title ?? ''), shopName, row.event_type as string)

    if (names.length === 0) {
      titleCleared += 1
      examples.push({ title: String(row.title), names: [], source: 'title-cleared' })
      const { error: updateError } = await supabase
        .from('shop_events')
        .update({ people: [], people_from_title: false })
        .eq('id', row.id)
      if (updateError) {
        console.warn(`Clear failed for ${row.id}: ${updateError.message}`)
      }
      continue
    }

    titleFound += 1
    examples.push({ title: String(row.title), names, source: 'title' })
    const { error: updateError } = await supabase
      .from('shop_events')
      .update({ people: names, people_from_title: true })
      .eq('id', row.id)
    if (updateError) {
      console.warn(`Title redo failed for ${row.id}: ${updateError.message}`)
    }
  }

  console.log(
    `--redo-title: ${checked} row(s) checked, ${titleFound} kept/updated, ${titleCleared} cleared`,
  )
  return { checked, titleFound, titleCleared }
}

async function main() {
  const supabase = getServiceSupabase()
  const cutoff = eventListCutoffIso()
  const examples: ExampleRow[] = []

  let rowsChecked = 0
  let structuredFound = 0
  let titleFallbackFound = 0
  let titleRowsCleared = 0

  if (includeRedoTitle) {
    const redo = await redoTitleFlaggedRows(supabase, cutoff, examples)
    titleFallbackFound += redo.titleFound
    titleRowsCleared += redo.titleCleared
    printSummary(redo.checked, structuredFound, titleFallbackFound, titleRowsCleared, examples)
    return
  }

  const { data: sourceRows, error: sourceError } = await supabase
    .from('shop_event_sources')
    .select('shop_id, url, shop:shops(website)')
    .eq('active', true)

  if (sourceError) {
    console.error('Failed to load event sources:', sourceError.message)
    process.exitCode = 1
    return
  }

  const sourceUrlByShop = new Map<string, string>()
  for (const row of sourceRows ?? []) {
    if (!sourceUrlByShop.has(row.shop_id)) {
      sourceUrlByShop.set(row.shop_id, String(row.url))
    }
    const shopRaw = row.shop as { website?: string | null } | { website?: string | null }[] | null
    const website = Array.isArray(shopRaw) ? shopRaw[0]?.website : shopRaw?.website
    if (website?.trim() && !sourceUrlByShop.has(`${row.shop_id}:website`)) {
      sourceUrlByShop.set(`${row.shop_id}:website`, website.trim().replace(/\/+$/, ''))
    }
  }

  function eventSourcePageUrl(shopId: string): string | null {
    return (
      sourceUrlByShop.get(shopId) ??
      (() => {
        const site = sourceUrlByShop.get(`${shopId}:website`)
        return site ? `${site}/events` : null
      })()
    )
  }

  const upcoming = await loadAllUpcomingAutoEvents(supabase, cutoff)
  console.log(`Upcoming auto events to check: ${upcoming.length}`)

  const robots = new RobotsCache()
  const bookmanagerConfigCache = new Map()

  for (const row of upcoming) {
    rowsChecked += 1
    const shop = shopFromRow(row)
    const detailUrl = detailUrlForEvent(row)
    if (!detailUrl) {
      if (rowsChecked % 25 === 0) {
        console.log(`… ${rowsChecked}/${upcoming.length} checked (${structuredFound} structured)`)
      }
      continue
    }

    let performers: string[] = []
    try {
      performers = await fetchStructuredPerformersForEventUrl(detailUrl, {
        robots,
        shopName: shop.name,
        shopTimezone: timezoneFromShopState(shop.state),
        eventSourcePageUrl: eventSourcePageUrl(row.shop_id),
        bookmanagerConfigCache,
      })
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      console.warn(`Structured fetch failed for ${row.id}: ${message}`)
    }

    if (performers.length > 0) {
      structuredFound += 1
      examples.push({ title: row.title, names: performers, source: 'structured' })
      const { error } = await supabase
        .from('shop_events')
        .update({ people: performers, people_from_title: false })
        .eq('id', row.id)
      if (error) {
        console.warn(`Update failed for ${row.id}: ${error.message}`)
      }
    }

    if (rowsChecked % 25 === 0) {
      console.log(`… ${rowsChecked}/${upcoming.length} checked (${structuredFound} structured)`)
    }
  }

  const afterStructured = await loadAllUpcomingAutoEvents(supabase, cutoff, {
    select: 'id, title, people, event_type, starts_at, ends_at, shop:shops(name)',
  })

  for (const row of afterStructured) {
    const people = (row.people as string[] | null) ?? []
    if (people.length > 0) continue

    const shopRaw = row.shop as { name: string } | { name: string }[] | null
    const shopName = Array.isArray(shopRaw) ? shopRaw[0]?.name ?? '' : shopRaw?.name ?? ''
    const fromTitle = titleNamesForRow(String(row.title ?? ''), shopName, row.event_type as string)
    if (fromTitle.length === 0) continue

    titleFallbackFound += 1
    examples.push({ title: String(row.title), names: fromTitle, source: 'title' })
    const { error } = await supabase
      .from('shop_events')
      .update({ people: fromTitle, people_from_title: true })
      .eq('id', row.id)
    if (error) {
      console.warn(`Title fallback update failed for ${row.id}: ${error.message}`)
    }
  }

  printSummary(rowsChecked, structuredFound, titleFallbackFound, titleRowsCleared, examples)
}

function printSummary(
  rowsChecked: number,
  structuredFound: number,
  titleFallbackFound: number,
  titleRowsCleared: number,
  examples: ExampleRow[],
): void {
  console.log('\nTotals:')
  console.log(`  Rows checked (structured pass): ${rowsChecked}`)
  console.log(`  Structured names found: ${structuredFound}`)
  console.log(`  Title names found: ${titleFallbackFound}`)
  console.log(`  Title rows cleared (--redo-title): ${titleRowsCleared}`)

  console.log('\nSample (up to 40 random, ≥30 structured when available):')
  for (const sample of pickBackfillSamples(examples, 40)) {
    if (sample.source === 'title-cleared') {
      console.log(`  • "${sample.title}" → (cleared) [title-cleared]`)
    } else {
      console.log(`  • "${sample.title}" → ${sample.names.join(', ')} [${sample.source}]`)
    }
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err)
  process.exitCode = 1
})
