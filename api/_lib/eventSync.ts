import { createHash } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  citiesClearlyDiffer,
  conservativePeopleFromTitle,
  formatAutoPriceLabel,
  guessEventType,
  normalizeSiblingEventTitleKey,
  pickShopForEventLocation,
  removeTitleDerivedPeople,
  sanitizeAutoEventPerformers,
  shouldSkipAutoEventTitle,
  type ShopLocationFields,
  timezoneFromShopState,
} from './eventNormalize.js'
import { isFetchFailureReason, resolveFetchFailure } from './fetchErrors.js'
import { normalizeWebsiteHost } from './websiteHost.js'
import { refillPeopleForSource } from './eventPeopleRefill.js'
import { type ParsedEventFact, readEventsFromUrl, RobotsCache } from './eventReader.js'

export type SourceRow = {
  id: string
  shop_id: string
  url: string
  active: boolean
  consecutive_failures: number
}

export type ShopRow = {
  id: string
  name: string
  city: string | null
  state: string | null
  website?: string | null
  address?: string | null
}

export type SyncSourceResultStatus =
  | 'ok'
  | 'no_events_found'
  | 'blocked_url'
  | 'robots_disallowed'
  | 'timeout'
  | 'not_supported'
  | 'fetch_failed'
  | 'rate_limited'
  | 'dns_not_found'
  | 'tls_error'
  | 'connection_reset'
  | 'not_html'
  | 'too_large'
  | `http_${number}`

export type SyncSourceResult = {
  sourceId: string
  status: SyncSourceResultStatus
  error: string | null
  foundCount: number
  added: number
  updated: number
  cancelled: number
  skippedWrongCity: number
  detailFetchWarnings: number
}

export type SyncRunSummary = {
  added: number
  updated: number
  cancelled: number
  skippedWrongCity: number
  failedSources: Array<{ sourceId: string; status: string; url: string }>
  sourceResults: SyncSourceResult[]
}

const MAX_FUTURE_DAYS = 90

export function externalIdFor(fact: ParsedEventFact): string {
  if (fact.eventUrl?.trim()) return fact.eventUrl.trim().slice(0, 300)
  const hash = createHash('sha256')
    .update(`${fact.title}|${fact.startDate}`)
    .digest('hex')
  return hash
}

type ExistingEventRow = {
  id: string
  status: string
  edited_manually: boolean
  title: string
  starts_at: string
  ends_at: string | null
  is_free: boolean
  price_text: string | null
  people: string[] | null
  people_from_title: boolean
  event_url: string | null
}

function isoTime(value: string | null | undefined): number | null {
  if (!value) return null
  const t = new Date(value).getTime()
  return Number.isNaN(t) ? null : t
}

function resolveAutoEventPeople(
  fact: ParsedEventFact,
  shopName: string,
  existing: ExistingEventRow | null,
): { people: string[]; people_from_title: boolean; applyPeople: boolean } {
  const structured = sanitizeAutoEventPerformers(fact.performers, shopName)
  if (structured.length > 0) {
    return { people: structured, people_from_title: false, applyPeople: true }
  }

  const fromTitle = sanitizeAutoEventPerformers(
    conservativePeopleFromTitle(fact.title, {
      eventType: guessEventType(fact.title, structured),
    }),
    shopName,
  )
  if (fromTitle.length > 0) {
    return { people: fromTitle, people_from_title: true, applyPeople: true }
  }

  if (existing?.people_from_title) {
    return { people: [], people_from_title: false, applyPeople: true }
  }

  return { people: [], people_from_title: false, applyPeople: false }
}

function peopleEqual(a: string[] | null | undefined, b: string[] | null | undefined): boolean {
  const left = (a ?? []).slice().sort()
  const right = (b ?? []).slice().sort()
  if (left.length !== right.length) return false
  return left.every((value, index) => value === right[index])
}

function autoEventFieldsChanged(existing: ExistingEventRow, patch: Record<string, unknown>): boolean {
  if (existing.title !== patch.title) return true
  if (isoTime(existing.starts_at) !== isoTime(patch.starts_at as string)) return true
  if (isoTime(existing.ends_at) !== isoTime((patch.ends_at as string | null) ?? null)) return true
  if (existing.is_free !== patch.is_free) return true
  if ((existing.price_text ?? null) !== (patch.price_text ?? null)) return true
  if (existing.status !== patch.status) return true
  if ((existing.event_url ?? null) !== (patch.event_url ?? null)) return true
  if ('people' in patch && !peopleEqual(existing.people, patch.people as string[])) return true
  if (
    'people_from_title' in patch &&
    existing.people_from_title !== (patch.people_from_title as boolean)
  ) {
    return true
  }
  return false
}

export function hostnameFromSourceUrl(url: string): string {
  return normalizeWebsiteHost(url)
}

async function loadShopsOnSameWebsiteHost(
  supabase: SupabaseClient,
  sourceShop: ShopRow,
  sourceUrl: string,
): Promise<ShopLocationFields[]> {
  const host =
    hostnameFromSourceUrl(sourceShop.website ?? '') || hostnameFromSourceUrl(sourceUrl)
  if (!host) return [sourceShop]

  const { data, error } = await supabase
    .from('shops')
    .select('id, name, city, state, address, website')
    .not('website', 'is', null)

  if (error || !data) return [sourceShop]

  return data.filter((row) => {
    const rowHost = hostnameFromSourceUrl(row.website ?? '')
    return rowHost === host
  }) as ShopLocationFields[]
}

function isTooFarFuture(startIso: string): boolean {
  const start = new Date(startIso).getTime()
  const limit = Date.now() + MAX_FUTURE_DAYS * 24 * 60 * 60 * 1000
  return start > limit
}

async function findSiblingPublishedDuplicate(
  supabase: SupabaseClient,
  hostShopIds: string[],
  targetShopId: string,
  externalId: string,
  title: string,
  startsAt: string,
): Promise<string | null> {
  if (hostShopIds.length <= 1) return null

  const { data: byExternal } = await supabase
    .from('shop_events')
    .select('id')
    .in('shop_id', hostShopIds)
    .neq('shop_id', targetShopId)
    .eq('external_id', externalId)
    .eq('status', 'published')
    .limit(1)

  const extHit = byExternal?.[0]
  if (extHit?.id) return extHit.id as string

  const titleKey = normalizeSiblingEventTitleKey(title)
  const { data: byTime } = await supabase
    .from('shop_events')
    .select('id, title')
    .in('shop_id', hostShopIds)
    .neq('shop_id', targetShopId)
    .eq('status', 'published')
    .eq('starts_at', startsAt)

  for (const row of byTime ?? []) {
    if (normalizeSiblingEventTitleKey(String(row.title)) === titleKey) {
      return row.id as string
    }
  }
  return null
}

function isPastEvent(fact: ParsedEventFact): boolean {
  const endMs = fact.endDate
    ? new Date(fact.endDate).getTime()
    : new Date(fact.startDate).getTime() + 2 * 60 * 60 * 1000
  return endMs < Date.now()
}

export function shortSyncError(err: unknown): string {
  if (err instanceof Error) return err.message.slice(0, 500)
  return String(err).slice(0, 500)
}

function mapErrorToSyncFailure(err: unknown): { status: SyncSourceResultStatus; errorNote: string } {
  const { reason, note } = resolveFetchFailure(err)
  const status = (isFetchFailureReason(reason) ? reason : 'fetch_failed') as SyncSourceResultStatus
  return { status, errorNote: note }
}

export async function syncEventSource(
  supabase: SupabaseClient,
  source: SourceRow,
  shop: ShopRow,
  robots: RobotsCache,
): Promise<SyncSourceResult> {
  const result: SyncSourceResult = {
    sourceId: source.id,
    status: 'ok',
    error: null,
    foundCount: 0,
    added: 0,
    updated: 0,
    cancelled: 0,
    skippedWrongCity: 0,
    detailFetchWarnings: 0,
  }

  const nowIso = new Date().toISOString()
  const shopsOnHost = await loadShopsOnSameWebsiteHost(supabase, shop, source.url)
  const hostShopIds = shopsOnHost.map((row) => row.id)

  const storedIdsQuery =
    hostShopIds.length > 0
      ? await supabase
          .from('shop_events')
          .select('external_id')
          .in('shop_id', hostShopIds)
          .not('external_id', 'is', null)
      : { data: [] as Array<{ external_id: string | null }>, error: null }

  const { data: storedIds, error: storedIdsError } = storedIdsQuery
  if (storedIdsError) throw storedIdsError

  const knownExternalIds = new Set<string>()
  for (const row of storedIds ?? []) {
    const id = row.external_id?.trim()
    if (id) knownExternalIds.add(id.slice(0, 300))
  }

  let events: ParsedEventFact[] = []
  try {
    const readResult = await readEventsFromUrl(source.url, {
      robots,
      checkRobots: true,
      shopTimezone: timezoneFromShopState(shop.state),
      knownExternalIds,
      listOnly: true,
    })
    events = readResult.events
    result.detailFetchWarnings += readResult.detailFetchWarnings
  } catch (err) {
    const { reason, note, causeCode } = resolveFetchFailure(err)
    const mappedStatus = (isFetchFailureReason(reason) ? reason : 'fetch_failed') as SyncSourceResultStatus
    console.error('Event source list read failed:', {
      sourceId: source.id,
      host: hostnameFromSourceUrl(source.url),
      status: mappedStatus,
      error: note,
      causeCode,
    })
    result.status = mappedStatus
    result.error = note
    await updateSourceRow(supabase, source.id, {
      last_checked_at: nowIso,
      last_status: mappedStatus,
      last_error: note,
      last_found_count: 0,
      consecutive_failures: source.consecutive_failures + 1,
    })
    return result
  }

  result.foundCount = events.length

  try {
    if (events.length === 0) {
      result.status = 'no_events_found'
    }

    for (const fact of events) {
      if (isTooFarFuture(fact.startDate) || isPastEvent(fact)) continue
      if (shouldSkipAutoEventTitle(fact.title)) continue

      const targetShop = pickShopForEventLocation(fact, shop, shopsOnHost)
      const timezone = timezoneFromShopState(targetShop.state)

      const eventCity = fact.location?.city
      if (citiesClearlyDiffer(eventCity, targetShop.city)) {
        result.skippedWrongCity += 1
        continue
      }

      const externalId = externalIdFor(fact)
      const { data: existing } = await supabase
        .from('shop_events')
        .select(
          'id, status, edited_manually, title, starts_at, ends_at, is_free, price_text, people, people_from_title, event_url',
        )
        .eq('shop_id', targetShop.id)
        .eq('external_id', externalId)
        .maybeSingle()

      if (existing?.status === 'hidden') {
        continue
      }

      const resolvedPeople = resolveAutoEventPeople(
        fact,
        targetShop.name,
        existing ? (existing as ExistingEventRow) : null,
      )
      const performers = resolvedPeople.people
      const eventType = guessEventType(fact.title, performers)
      const priceText = formatAutoPriceLabel(fact.isFree, fact.priceText)
      const status = fact.cancelled ? 'cancelled' : 'published'

      if (!existing) {
        const siblingDup = await findSiblingPublishedDuplicate(
          supabase,
          hostShopIds,
          targetShop.id,
          externalId,
          fact.title,
          fact.startDate,
        )
        if (siblingDup) continue

        const { error } = await supabase.from('shop_events').upsert(
          {
            shop_id: targetShop.id,
            title: fact.title,
            event_type: eventType,
            people: performers,
            people_from_title: resolvedPeople.people_from_title,
            starts_at: fact.startDate,
            ends_at: fact.endDate ?? null,
            timezone,
            is_free: fact.isFree,
            price_text: priceText,
            event_url: fact.eventUrl,
            description: null,
            status,
            source: 'auto',
            source_url: source.url,
            external_id: externalId,
            edited_manually: false,
            last_seen_at: nowIso,
          },
          { onConflict: 'shop_id,external_id' },
        )
        if (!error) result.added += 1
        continue
      }

      if (existing.edited_manually) {
        const patch: Record<string, unknown> = { last_seen_at: nowIso }
        let changed = false
        if (fact.cancelled && existing.status !== 'cancelled') {
          patch.status = 'cancelled'
          changed = true
        }
        await supabase.from('shop_events').update(patch).eq('id', existing.id)
        if (changed) {
          result.updated += 1
          result.cancelled += 1
        }
        continue
      }

      const autoPatch: Record<string, unknown> = {
        title: fact.title,
        event_type: eventType,
        starts_at: fact.startDate,
        ends_at: fact.endDate ?? null,
        timezone,
        is_free: fact.isFree,
        price_text: priceText,
        event_url: fact.eventUrl,
        status,
        source_url: source.url,
        last_seen_at: nowIso,
      }
      if (resolvedPeople.applyPeople) {
        autoPatch.people = performers
        autoPatch.people_from_title = resolvedPeople.people_from_title
      }

      const row = existing as ExistingEventRow
      if (autoEventFieldsChanged(row, autoPatch)) {
        const { error } = await supabase.from('shop_events').update(autoPatch).eq('id', existing.id)
        if (!error) {
          result.updated += 1
          if (fact.cancelled) result.cancelled += 1
        }
      } else {
        await supabase.from('shop_events').update({ last_seen_at: nowIso }).eq('id', existing.id)
      }
    }

    try {
      const refill = await refillPeopleForSource(supabase, {
        shopIds: hostShopIds,
        shopName: shop.name,
        shopState: shop.state,
        eventSourcePageUrl: source.url,
        robots,
      })
      result.detailFetchWarnings = refill.warnings
    } catch (refillErr) {
      result.detailFetchWarnings += 1
      const { note, causeCode } = resolveFetchFailure(refillErr)
      console.warn('People refill failed:', {
        sourceId: source.id,
        host: hostnameFromSourceUrl(source.url),
        error: note,
        causeCode,
      })
    }

    const lastStatus = result.status === 'no_events_found' ? 'no_events_found' : 'ok'
    if (lastStatus === 'ok') result.status = 'ok'

    await updateSourceRow(supabase, source.id, {
      last_checked_at: nowIso,
      last_status: lastStatus,
      last_error: null,
      last_found_count: events.length,
      consecutive_failures: 0,
    })
    return result
  } catch (err) {
    const processingNote = shortSyncError(err)
    console.error('Event source processing error:', {
      sourceId: source.id,
      host: hostnameFromSourceUrl(source.url),
      error: processingNote,
    })

    try {
      const refill = await refillPeopleForSource(supabase, {
        shopIds: hostShopIds,
        shopName: shop.name,
        shopState: shop.state,
        eventSourcePageUrl: source.url,
        robots,
      })
      result.detailFetchWarnings += refill.warnings
    } catch (refillErr) {
      result.detailFetchWarnings += 1
      const { note, causeCode } = resolveFetchFailure(refillErr)
      console.warn('People refill failed:', {
        sourceId: source.id,
        host: hostnameFromSourceUrl(source.url),
        error: note,
        causeCode,
      })
    }

    const lastStatus = events.length === 0 ? 'no_events_found' : 'ok'
    result.status = lastStatus
    result.error = lastStatus === 'ok' ? null : processingNote

    await updateSourceRow(supabase, source.id, {
      last_checked_at: nowIso,
      last_status: lastStatus,
      last_error: lastStatus === 'ok' ? null : processingNote.slice(0, 500),
      last_found_count: events.length,
      consecutive_failures: 0,
    })
    return result
  }
}

async function updateSourceRow(
  supabase: SupabaseClient,
  id: string,
  patch: Record<string, unknown>,
): Promise<void> {
  await supabase.from('shop_event_sources').update(patch).eq('id', id)
}

export type SyncSourceProgress = {
  index: number
  total: number
  shopName: string
  result: SyncSourceResult
  elapsedMs: number
}

export type RunEventSyncOptions = {
  sourceIds?: string[]
  deadlineMs?: number
  /** Max sources in flight; never two on the same hostname at once */
  parallelSources?: number
  onSourceComplete?: (progress: SyncSourceProgress) => void
}

function emptySourceResult(sourceId: string): SyncSourceResult {
  return {
    sourceId,
    status: 'fetch_failed',
    error: null,
    foundCount: 0,
    added: 0,
    updated: 0,
    cancelled: 0,
    skippedWrongCity: 0,
    detailFetchWarnings: 0,
  }
}

async function markSourceSyncFailed(
  supabase: SupabaseClient,
  source: SourceRow,
  status: SyncSourceResult['status'],
  message: string,
): Promise<void> {
  try {
    await updateSourceRow(supabase, source.id, {
      last_checked_at: new Date().toISOString(),
      last_status: status,
      last_error: message.slice(0, 500),
      last_found_count: 0,
      consecutive_failures: source.consecutive_failures + 1,
    })
  } catch (updateError) {
    console.error('Failed to persist shop_event_sources failure row:', shortSyncError(updateError))
  }
}

async function syncOneSource(
  supabase: SupabaseClient,
  source: SourceRow,
  robots: RobotsCache,
  progress: { total: number; nextIndex: () => number; onSourceComplete?: RunEventSyncOptions['onSourceComplete'] },
): Promise<SyncSourceResult> {
  const started = Date.now()
  let shopName = 'Unknown shop'

  try {
    const { data: shop, error: shopError } = await supabase
      .from('shops')
      .select('id, name, city, state, website, address')
      .eq('id', source.shop_id)
      .maybeSingle()

    if (shopError) throw shopError
    if (!shop) {
      const message = 'shop_not_found'
      const result = { ...emptySourceResult(source.id), status: 'fetch_failed' as const, error: message }
      await markSourceSyncFailed(supabase, source, 'fetch_failed', message)
      progress.onSourceComplete?.({
        index: progress.nextIndex(),
        total: progress.total,
        shopName,
        result,
        elapsedMs: Date.now() - started,
      })
      return result
    }

    shopName = shop.name?.trim() || 'Unknown shop'
    const result = await syncEventSource(supabase, source, shop as ShopRow, robots)
    progress.onSourceComplete?.({
      index: progress.nextIndex(),
      total: progress.total,
      shopName,
      result,
      elapsedMs: Date.now() - started,
    })
    return result
  } catch (err) {
    const { status, errorNote } = mapErrorToSyncFailure(err)
    const result: SyncSourceResult = {
      ...emptySourceResult(source.id),
      status,
      error: errorNote,
    }
    await markSourceSyncFailed(supabase, source, status, errorNote)
    progress.onSourceComplete?.({
      index: progress.nextIndex(),
      total: progress.total,
      shopName,
      result,
      elapsedMs: Date.now() - started,
    })
    return result
  }
}

function mergeSourceResult(summary: SyncRunSummary, result: SyncSourceResult, sourceUrl: string): void {
  summary.sourceResults.push(result)
  summary.added += result.added
  summary.updated += result.updated
  summary.cancelled += result.cancelled
  summary.skippedWrongCity += result.skippedWrongCity

  if (result.status !== 'ok' && result.status !== 'no_events_found') {
    summary.failedSources.push({
      sourceId: result.sourceId,
      status: result.status,
      url: sourceUrl,
    })
  }
}

async function runEventSyncParallel(
  supabase: SupabaseClient,
  sources: SourceRow[],
  options: RunEventSyncOptions,
  robots: RobotsCache,
  summary: SyncRunSummary,
  deadline: number,
  progressState: {
    total: number
    nextIndex: () => number
    onSourceComplete?: RunEventSyncOptions['onSourceComplete']
  },
): Promise<void> {
  const maxParallel = Math.max(1, options.parallelSources ?? 1)
  const queue = [...sources]
  const hostsInUse = new Set<string>()
  const inFlight = new Set<Promise<void>>()

  const tryStart = (): void => {
    while (Date.now() < deadline && inFlight.size < maxParallel && queue.length > 0) {
      const pickIndex = queue.findIndex((source) => {
        const host = hostnameFromSourceUrl(source.url)
        return host && !hostsInUse.has(host)
      })
      if (pickIndex === -1) break

      const [source] = queue.splice(pickIndex, 1)
      const host = hostnameFromSourceUrl(source.url)

      const runSource = async (): Promise<void> => {
        const result = await syncOneSource(supabase, source, robots, progressState)
        mergeSourceResult(summary, result, source.url)
      }

      if (!host) {
        const job = runSource()
        inFlight.add(job)
        void job.finally(() => {
          inFlight.delete(job)
          tryStart()
        })
        continue
      }

      hostsInUse.add(host)
      const job = runSource().finally(() => {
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
    if (Date.now() < deadline) {
      tryStart()
    }
    await Promise.race(inFlight)
  }

  if (Date.now() >= deadline && queue.length > 0) {
    console.info(`Event sync stopped at time budget with ${queue.length} source(s) remaining`)
  }
}

async function cleanupTitleDerivedAutoEventPeople(supabase: SupabaseClient): Promise<void> {
  const { data, error } = await supabase
    .from('shop_events')
    .select('id, title, people, people_from_title')
    .eq('source', 'auto')
    .neq('status', 'hidden')

  if (error || !data?.length) return

  let cleared = 0
  let trimmed = 0

  for (const row of data) {
    if (row.people_from_title === true) continue
    const people = (row.people as string[] | null) ?? []
    if (people.length === 0) continue
    const cleaned = removeTitleDerivedPeople(String(row.title ?? ''), people)
    if (cleaned.length === people.length) continue
    if (cleaned.length === 0) cleared += 1
    else trimmed += 1
    await supabase.from('shop_events').update({ people: cleaned }).eq('id', row.id)
  }

  if (cleared > 0 || trimmed > 0) {
    console.info(
      `Title-derived people cleanup: ${cleared} event(s) cleared, ${trimmed} event(s) trimmed`,
    )
  }
}

async function hideIneligibleAutoEvents(supabase: SupabaseClient): Promise<void> {
  const { data, error } = await supabase
    .from('shop_events')
    .select('id, title')
    .eq('source', 'auto')
    .eq('status', 'published')

  if (error || !data?.length) return

  const ids = data
    .filter((row) => shouldSkipAutoEventTitle(String(row.title ?? '')))
    .map((row) => row.id)

  if (ids.length === 0) return

  await supabase.from('shop_events').update({ status: 'hidden' }).in('id', ids)
}

export async function runEventSync(
  supabase: SupabaseClient,
  options: RunEventSyncOptions = {},
): Promise<SyncRunSummary> {
  const deadline = Date.now() + (options.deadlineMs ?? 45_000)
  const robots = new RobotsCache()

  await hideIneligibleAutoEvents(supabase)
  await cleanupTitleDerivedAutoEventPeople(supabase)

  let query = supabase
    .from('shop_event_sources')
    .select('id, shop_id, url, active, consecutive_failures')
    .eq('active', true)
    .order('last_checked_at', { ascending: true, nullsFirst: true })

  if (options.sourceIds?.length) {
    query = query.in('id', options.sourceIds)
  }

  const { data: sources, error } = await query
  if (error) {
    console.error('Event sync failed loading sources:', error)
    throw error
  }

  const summary: SyncRunSummary = {
    added: 0,
    updated: 0,
    cancelled: 0,
    skippedWrongCity: 0,
    failedSources: [],
    sourceResults: [],
  }

  const rows = (sources ?? []) as SourceRow[]
  const parallel = options.parallelSources ?? 1
  let completedIndex = 0
  const progressState = {
    total: rows.length,
    nextIndex: () => {
      completedIndex += 1
      return completedIndex
    },
    onSourceComplete: options.onSourceComplete,
  }

  if (parallel <= 1) {
    for (const source of rows) {
      if (Date.now() >= deadline) break
      const result = await syncOneSource(supabase, source, robots, progressState)
      mergeSourceResult(summary, result, source.url)
    }
    await cleanupTitleDerivedAutoEventPeople(supabase)
    return summary
  }

  await runEventSyncParallel(supabase, rows, options, robots, summary, deadline, progressState)
  await cleanupTitleDerivedAutoEventPeople(supabase)
  return summary
}

export async function sendSyncSummaryEmail(summary: SyncRunSummary): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY?.trim()
  if (!apiKey) {
    console.info(
      'Event sync summary email skipped (no RESEND_API_KEY):',
      JSON.stringify({
        added: summary.added,
        updated: summary.updated,
        cancelled: summary.cancelled,
        skippedWrongCity: summary.skippedWrongCity,
        failedSources: summary.failedSources.length,
      }),
    )
    return
  }

  const from = process.env.EMAIL_FROM?.trim()
  if (!from) {
    console.info('Event sync summary email skipped (no EMAIL_FROM)')
    return
  }

  const failed = summary.failedSources.length
  const subject = `aroundd events: ${summary.added} new, ${failed} failed`
  const siteUrl = process.env.SITE_URL?.trim() || process.env.VITE_SITE_URL?.trim() || ''
  const body = [
    `Added: ${summary.added}`,
    `Updated: ${summary.updated}`,
    `Cancelled: ${summary.cancelled}`,
    `Skipped (wrong city): ${summary.skippedWrongCity}`,
    `Failed sources: ${failed}`,
    '',
    siteUrl ? `Admin events: ${siteUrl}/admin/events` : 'Admin events: /admin/events',
    siteUrl ? `Event sources: ${siteUrl}/admin/event-sources` : 'Event sources: /admin/event-sources',
  ].join('\n')

  await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from,
      to: ['hello@createmoney.co'],
      subject,
      text: body,
    }),
  })
}
