import { createHash } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  citiesClearlyDiffer,
  conservativePeopleFromTitle,
  formatAutoPriceLabel,
  formatVenueAddress,
  guessEventType,
  matchPlaceInTown,
  normalizeSiblingEventTitleKey,
  sanitizeAutoEventPerformers,
  shouldSkipAutoEventTitle,
  timezoneFromShopState,
  type TownPlace,
} from './eventNormalize.js'
import { isFetchFailureReason, resolveFetchFailure } from './fetchErrors.js'
import { htmlToPlainText, plainTextOrNull } from './plainText.js'
import { normalizeWebsiteHost } from './websiteHost.js'
import { refillPeopleForSource } from './eventPeopleRefill.js'
import { EVENT_WINDOW_DAYS, type ParsedEventFact, readEventsFromUrl, RobotsCache } from './eventReader.js'

export type EventSourceKind = 'venue_page' | 'calendar_feed' | 'town_calendar'

export type SourceRow = {
  id: string
  shop_id: string | null
  town: string | null
  url: string
  kind: EventSourceKind | null
  label: string | null
  auto_publish: boolean
  active: boolean
  consecutive_failures: number
}

type PlaceRow = {
  id: string
  name: string
  city: string | null
  state: string | null
  address: string | null
  town: string | null
}

type TownRow = {
  slug: string
  name: string
  state: string
  timezone: string | null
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
  addedPending: number
  addedPublished: number
  updated: number
  skippedWrongCity: number
  skippedDuplicate: number
  saveErrors: number
  detailFetchWarnings: number
}

export type SyncRunSummary = {
  sourcesScheduled: number
  sourcesChecked: number
  addedPending: number
  addedPublished: number
  updated: number
  skippedWrongCity: number
  skippedDuplicate: number
  saveErrors: number
  failedSources: Array<{ sourceId: string; status: string; url: string; error: string | null }>
  sourceResults: SyncSourceResult[]
}

/** Values allowed by the shop_event_sources.last_status check constraint. */
const STORABLE_SOURCE_STATUSES = new Set([
  'ok',
  'no_events_found',
  'blocked_url',
  'robots_disallowed',
  'timeout',
  'not_supported',
  'fetch_failed',
  'rate_limited',
  'dns_not_found',
  'tls_error',
  'not_html',
  'too_large',
])

function storableSourceStatus(status: string): string {
  if (STORABLE_SOURCE_STATUSES.has(status) || /^http_\d{3}$/.test(status)) return status
  return 'fetch_failed'
}

const EXISTING_EVENT_SELECT =
  'id, external_id, status, edited_manually, title, event_type, starts_at, ends_at, is_free, price_text, people, people_from_title, event_url, shop_id, venue_name, venue_address, town'

type ExistingEventRow = {
  id: string
  external_id: string
  status: string
  edited_manually: boolean
  title: string
  event_type: string
  starts_at: string
  ends_at: string | null
  is_free: boolean
  price_text: string | null
  people: string[] | null
  people_from_title: boolean
  event_url: string | null
  shop_id: string | null
  venue_name: string | null
  venue_address: string | null
  town: string | null
}

export function externalIdFor(fact: ParsedEventFact, urlIsShared = false): string {
  if (fact.externalId?.trim()) return fact.externalId.trim().slice(0, 300)
  const url = fact.eventUrl?.trim()
  if (url && !urlIsShared) return url.slice(0, 300)
  return createHash('sha256')
    .update(`${url ?? ''}|${fact.title}|${fact.startDate}`)
    .digest('hex')
}

function isoTime(value: string | null | undefined): number | null {
  if (!value) return null
  const t = new Date(value).getTime()
  return Number.isNaN(t) ? null : t
}

function resolveAutoEventPeople(
  fact: ParsedEventFact,
  placeName: string,
  existing: ExistingEventRow | null,
): { people: string[]; people_from_title: boolean; applyPeople: boolean } {
  const structured = sanitizeAutoEventPerformers(fact.performers, placeName)
  if (structured.length > 0) {
    return { people: structured, people_from_title: false, applyPeople: true }
  }

  const fromTitle = sanitizeAutoEventPerformers(conservativePeopleFromTitle(fact.title), placeName)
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
  for (const [key, value] of Object.entries(patch)) {
    if (key === 'last_seen_at') continue
    const current = (existing as Record<string, unknown>)[key]
    if (key === 'starts_at' || key === 'ends_at') {
      if (isoTime(current as string | null) !== isoTime(value as string | null)) return true
      continue
    }
    if (key === 'people') {
      if (!peopleEqual(current as string[] | null, value as string[])) return true
      continue
    }
    if ((current ?? null) !== (value ?? null)) return true
  }
  return false
}

export function hostnameFromSourceUrl(url: string): string {
  return normalizeWebsiteHost(url)
}

function isTooFarFuture(startIso: string): boolean {
  const start = new Date(startIso).getTime()
  return start > Date.now() + EVENT_WINDOW_DAYS * 24 * 60 * 60 * 1000
}

function isPastEvent(fact: ParsedEventFact): boolean {
  const endMs = fact.endDate
    ? new Date(fact.endDate).getTime()
    : new Date(fact.startDate).getTime() + 2 * 60 * 60 * 1000
  return endMs < Date.now()
}

function isValidDate(value: string | undefined): boolean {
  return Boolean(value) && !Number.isNaN(new Date(value as string).getTime())
}

function duplicateKey(startsAt: string, title: string): string {
  return `${isoTime(startsAt) ?? startsAt}|${normalizeSiblingEventTitleKey(title)}`
}

export function shortSyncError(err: unknown): string {
  if (err instanceof Error) return err.message.slice(0, 500)
  if (err && typeof err === 'object' && 'message' in err && typeof err.message === 'string') {
    return err.message.slice(0, 500)
  }
  return String(err).slice(0, 500)
}

/** Shared per-run lookups so each source doesn't reload towns and places. */
export class SyncContext {
  readonly robots = new RobotsCache()
  private readonly supabase: SupabaseClient
  private towns: Map<string, TownRow> | null = null
  private placesByTown = new Map<string, Promise<PlaceRow[]>>()

  /** Epoch ms when reads and saves for the current run must stop. */
  readonly deadline: number | null

  constructor(supabase: SupabaseClient, deadline: number | null = null) {
    this.supabase = supabase
    this.deadline = deadline
  }

  timeUp(): boolean {
    return this.deadline != null && Date.now() >= this.deadline
  }

  async town(slug: string): Promise<TownRow | null> {
    if (!this.towns) {
      const { data, error } = await this.supabase.from('towns').select('slug, name, state, timezone')
      if (error) throw error
      this.towns = new Map((data ?? []).map((row) => [String(row.slug), row as TownRow]))
    }
    return this.towns.get(slug) ?? null
  }

  placesInTown(slug: string): Promise<PlaceRow[]> {
    let pending = this.placesByTown.get(slug)
    if (!pending) {
      pending = (async () => {
        const { data, error } = await this.supabase
          .from('shops')
          .select('id, name, city, state, address, town')
          .eq('town', slug)
          .eq('is_archived', false)
        if (error) throw error
        return (data ?? []) as PlaceRow[]
      })()
      this.placesByTown.set(slug, pending)
    }
    return pending
  }
}

async function updateSourceRow(
  supabase: SupabaseClient,
  id: string,
  patch: Record<string, unknown>,
): Promise<void> {
  if (typeof patch.last_status === 'string') {
    patch.last_status = storableSourceStatus(patch.last_status)
  }
  const { error } = await supabase.from('shop_event_sources').update(patch).eq('id', id)
  if (error) {
    console.error('Failed to update shop_event_sources row:', { sourceId: id, error: error.message })
  }
}

function emptySourceResult(sourceId: string): SyncSourceResult {
  return {
    sourceId,
    status: 'ok',
    error: null,
    foundCount: 0,
    addedPending: 0,
    addedPublished: 0,
    updated: 0,
    skippedWrongCity: 0,
    skippedDuplicate: 0,
    saveErrors: 0,
    detailFetchWarnings: 0,
  }
}

function recordSaveError(
  result: SyncSourceResult,
  sourceId: string,
  action: string,
  detail: { externalId?: string; eventId?: string; title?: string },
  error: { message?: string; code?: string; details?: string | null },
): void {
  result.saveErrors += 1
  console.error(`Event ${action} failed:`, {
    sourceId,
    ...detail,
    code: error.code,
    error: error.message,
    details: error.details ?? undefined,
  })
}

async function loadExistingEvents(
  supabase: SupabaseClient,
  sourceId: string,
): Promise<Map<string, ExistingEventRow>> {
  const { data, error } = await supabase
    .from('shop_events')
    .select(EXISTING_EVENT_SELECT)
    .eq('source_id', sourceId)
    .not('external_id', 'is', null)
    .gte('starts_at', new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString())
  if (error) throw error
  return new Map((data ?? []).map((row) => [String(row.external_id), row as ExistingEventRow]))
}

/** Events already listed in the town by another source (or entered by hand), keyed by start + title. */
async function loadOtherTownEventKeys(
  supabase: SupabaseClient,
  town: string,
  sourceId: string,
): Promise<Set<string>> {
  const { data, error } = await supabase
    .from('shop_events')
    .select('title, starts_at, source_id')
    .eq('town', town)
    .neq('status', 'hidden')
    .gte('starts_at', new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString())
    .lte('starts_at', new Date(Date.now() + (EVENT_WINDOW_DAYS + 1) * 24 * 60 * 60 * 1000).toISOString())
  if (error) throw error
  const keys = new Set<string>()
  for (const row of data ?? []) {
    if (row.source_id === sourceId) continue
    keys.add(duplicateKey(String(row.starts_at), String(row.title)))
  }
  return keys
}

export async function syncEventSource(
  supabase: SupabaseClient,
  source: SourceRow,
  ctx: SyncContext,
): Promise<SyncSourceResult> {
  const result = emptySourceResult(source.id)
  const nowIso = new Date().toISOString()

  let shop: PlaceRow | null = null
  if (source.shop_id) {
    const { data, error } = await supabase
      .from('shops')
      .select('id, name, city, state, address, town')
      .eq('id', source.shop_id)
      .maybeSingle()
    if (error) throw error
    if (!data) throw new Error('Place for this source was not found')
    shop = data as PlaceRow
  }

  const townSlug = source.town?.trim() || shop?.town?.trim() || null
  if (!townSlug) {
    throw new Error('Source has no town: set a town on the source or on its place')
  }
  const town = await ctx.town(townSlug)
  const timezone =
    town?.timezone?.trim() || timezoneFromShopState(shop?.state ?? town?.state ?? null)

  let events: ParsedEventFact[]
  try {
    const readResult = await readEventsFromUrl(source.url, {
      robots: ctx.robots,
      checkRobots: true,
      timezone,
      deadlineAt: ctx.deadline ?? undefined,
    })
    events = readResult.events
    result.detailFetchWarnings += readResult.detailFetchWarnings
  } catch (err) {
    const { reason, note, causeCode } = resolveFetchFailure(err)
    const status = (isFetchFailureReason(reason) ? reason : 'fetch_failed') as SyncSourceResultStatus
    console.error('Event source read failed:', {
      sourceId: source.id,
      host: hostnameFromSourceUrl(source.url),
      status,
      error: note,
      causeCode,
    })
    result.status = status
    result.error = note
    await updateSourceRow(supabase, source.id, {
      last_checked_at: nowIso,
      last_status: status,
      last_error: note,
      last_found_count: 0,
      consecutive_failures: source.consecutive_failures + 1,
    })
    return result
  }

  result.foundCount = events.length
  if (events.length === 0) result.status = 'no_events_found'

  const [existingByExternalId, otherTownKeys, townPlaces] = await Promise.all([
    loadExistingEvents(supabase, source.id),
    loadOtherTownEventKeys(supabase, townSlug, source.id),
    shop ? Promise.resolve([] as PlaceRow[]) : ctx.placesInTown(townSlug),
  ])
  const placeCandidates: TownPlace[] = townPlaces.map((place) => ({
    id: place.id,
    name: place.name,
    address: place.address,
  }))
  const placeNames = new Map(townPlaces.map((place) => [place.id, place.name]))

  const urlCounts = new Map<string, number>()
  for (const fact of events) {
    const url = fact.eventUrl?.trim()
    if (url) urlCounts.set(url, (urlCounts.get(url) ?? 0) + 1)
  }

  let stoppedEarly = false
  for (const fact of events) {
    if (ctx.timeUp()) {
      stoppedEarly = true
      break
    }
    if (!isValidDate(fact.startDate)) continue
    if (fact.endDate && !isValidDate(fact.endDate)) fact.endDate = undefined
    if (isTooFarFuture(fact.startDate) || isPastEvent(fact)) continue
    if (shouldSkipAutoEventTitle(fact.title)) continue

    if (shop && citiesClearlyDiffer(fact.location?.city, shop.city)) {
      result.skippedWrongCity += 1
      continue
    }

    let shopId: string | null = shop?.id ?? null
    let venueName: string | null = null
    let venueAddress: string | null = null
    if (!shop) {
      const matched = matchPlaceInTown(fact.location, placeCandidates)
      if (matched) {
        shopId = matched.id
      } else if (fact.venue) {
        venueName = plainTextOrNull(fact.venue.name, 200)
        venueAddress = plainTextOrNull(fact.venue.address, 300)
      } else {
        venueName = plainTextOrNull(fact.location?.name, 200)
        venueAddress = plainTextOrNull(formatVenueAddress(fact.location), 300)
      }
    }
    const placeName = shop?.name ?? (shopId ? placeNames.get(shopId) : null) ?? venueName ?? ''

    const url = fact.eventUrl?.trim()
    const externalId = externalIdFor(fact, Boolean(url && (urlCounts.get(url) ?? 0) > 1))
    const existing = existingByExternalId.get(externalId) ?? null

    if (existing?.status === 'hidden') continue

    const resolvedPeople = resolveAutoEventPeople(fact, placeName, existing)
    const eventType = guessEventType(fact.title, resolvedPeople.people)
    const priceText = formatAutoPriceLabel(fact.isFree, fact.priceText)

    const fields: Record<string, unknown> = {
      title: htmlToPlainText(fact.title).slice(0, 300),
      event_type: eventType,
      starts_at: fact.startDate,
      ends_at: fact.endDate ?? null,
      timezone,
      is_free: fact.isFree,
      price_text: priceText,
      event_url: url ? url.slice(0, 500) : null,
      shop_id: shopId,
      venue_name: venueName,
      venue_address: venueAddress,
      town: townSlug,
    }

    if (!existing) {
      if (fact.cancelled) continue
      const key = duplicateKey(fact.startDate, fact.title)
      if (otherTownKeys.has(key)) {
        result.skippedDuplicate += 1
        continue
      }

      const status = source.auto_publish ? 'published' : 'pending'
      const { data, error } = await supabase
        .from('shop_events')
        .upsert(
          {
            ...fields,
            people: resolvedPeople.people,
            people_from_title: resolvedPeople.people_from_title,
            description: null,
            status,
            source: 'auto',
            source_url: source.url.slice(0, 500),
            source_id: source.id,
            external_id: externalId,
            edited_manually: false,
            last_seen_at: nowIso,
          },
          { onConflict: 'source_id,external_id', ignoreDuplicates: true },
        )
        .select('id')

      if (error) {
        recordSaveError(result, source.id, 'insert', { externalId, title: fact.title }, error)
        continue
      }
      if ((data ?? []).length > 0) {
        otherTownKeys.add(key)
        if (status === 'published') result.addedPublished += 1
        else result.addedPending += 1
      }
      continue
    }

    if (existing.edited_manually) {
      const { error } = await supabase
        .from('shop_events')
        .update({ last_seen_at: nowIso })
        .eq('id', existing.id)
      if (error) {
        recordSaveError(result, source.id, 'last_seen update', { eventId: existing.id }, error)
      }
      continue
    }

    const patch: Record<string, unknown> = { ...fields, source_id: source.id }
    if (resolvedPeople.applyPeople) {
      patch.people = resolvedPeople.people
      patch.people_from_title = resolvedPeople.people_from_title
    }
    // Admin decisions (approve, hide, cancel) are never changed by the sync. A pending event
    // is only published here when the source has since been marked trusted.
    if (existing.status === 'pending' && fact.cancelled) {
      patch.status = 'cancelled'
    } else if (existing.status === 'pending' && source.auto_publish) {
      patch.status = 'published'
    }

    const changed = autoEventFieldsChanged(existing, patch)
    const { error } = await supabase
      .from('shop_events')
      .update(changed ? { ...patch, last_seen_at: nowIso } : { last_seen_at: nowIso })
      .eq('id', existing.id)
    if (error) {
      recordSaveError(result, source.id, 'update', { eventId: existing.id, externalId }, error)
    } else if (changed) {
      result.updated += 1
    }
  }

  if (!stoppedEarly && !ctx.timeUp()) {
    try {
      const refill = await refillPeopleForSource(supabase, {
        sourceId: source.id,
        placeName: shop?.name ?? '',
        robots: ctx.robots,
        deadlineAt: ctx.deadline ?? undefined,
      })
      result.detailFetchWarnings += refill.warnings
    } catch (refillErr) {
      result.detailFetchWarnings += 1
      console.warn('People refill failed:', {
        sourceId: source.id,
        error: shortSyncError(refillErr),
      })
    }
  }

  const notes = [
    result.saveErrors > 0 ? `${result.saveErrors} event(s) could not be saved` : null,
    stoppedEarly ? 'Time limit reached; remaining events will be added on the next check' : null,
  ].filter(Boolean)
  if (stoppedEarly) result.error = notes.join('; ')

  await updateSourceRow(supabase, source.id, {
    last_checked_at: nowIso,
    last_status: result.status,
    last_error: notes.length > 0 ? notes.join('; ') : null,
    last_found_count: events.length,
    consecutive_failures: 0,
  })
  return result
}

export type SyncSourceProgress = {
  index: number
  total: number
  label: string
  result: SyncSourceResult
  elapsedMs: number
}

export type RunEventSyncOptions = {
  sourceIds?: string[]
  deadlineMs?: number
  /** Also cut reads, saves and the people refill short at the deadline (not just new sources). */
  stopReadsAtDeadline?: boolean
  /** Max sources in flight; never two on the same hostname at once */
  parallelSources?: number
  onSourceComplete?: (progress: SyncSourceProgress) => void
}

function sourceLabel(source: SourceRow): string {
  return source.label?.trim() || hostnameFromSourceUrl(source.url) || source.url
}

async function syncOneSource(
  supabase: SupabaseClient,
  source: SourceRow,
  ctx: SyncContext,
): Promise<SyncSourceResult> {
  try {
    return await syncEventSource(supabase, source, ctx)
  } catch (err) {
    const { reason } = resolveFetchFailure(err)
    const status = (isFetchFailureReason(reason) ? reason : 'fetch_failed') as SyncSourceResultStatus
    const message = shortSyncError(err)
    console.error('Event source sync failed:', { sourceId: source.id, status, error: message })
    await updateSourceRow(supabase, source.id, {
      last_checked_at: new Date().toISOString(),
      last_status: status,
      last_error: message,
      last_found_count: 0,
      consecutive_failures: source.consecutive_failures + 1,
    })
    return { ...emptySourceResult(source.id), status, error: message }
  }
}

function mergeSourceResult(summary: SyncRunSummary, result: SyncSourceResult, sourceUrl: string): void {
  summary.sourceResults.push(result)
  summary.sourcesChecked += 1
  summary.addedPending += result.addedPending
  summary.addedPublished += result.addedPublished
  summary.updated += result.updated
  summary.skippedWrongCity += result.skippedWrongCity
  summary.skippedDuplicate += result.skippedDuplicate
  summary.saveErrors += result.saveErrors

  if (result.status !== 'ok' && result.status !== 'no_events_found') {
    summary.failedSources.push({
      sourceId: result.sourceId,
      status: result.status,
      url: sourceUrl,
      error: result.error,
    })
  }
}

export async function runEventSync(
  supabase: SupabaseClient,
  options: RunEventSyncOptions = {},
): Promise<SyncRunSummary> {
  const deadline = Date.now() + (options.deadlineMs ?? 45_000)
  const ctx = new SyncContext(supabase, options.stopReadsAtDeadline ? deadline : null)

  let query = supabase
    .from('shop_event_sources')
    .select('id, shop_id, town, url, kind, label, auto_publish, active, consecutive_failures')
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

  const rows = (sources ?? []) as SourceRow[]
  const summary: SyncRunSummary = {
    sourcesScheduled: rows.length,
    sourcesChecked: 0,
    addedPending: 0,
    addedPublished: 0,
    updated: 0,
    skippedWrongCity: 0,
    skippedDuplicate: 0,
    saveErrors: 0,
    failedSources: [],
    sourceResults: [],
  }

  const maxParallel = Math.max(1, options.parallelSources ?? 1)
  const queue = [...rows]
  const hostsInUse = new Set<string>()
  const inFlight = new Set<Promise<void>>()
  let completed = 0

  const runSource = async (source: SourceRow): Promise<void> => {
    const started = Date.now()
    const result = await syncOneSource(supabase, source, ctx)
    mergeSourceResult(summary, result, source.url)
    completed += 1
    options.onSourceComplete?.({
      index: completed,
      total: rows.length,
      label: sourceLabel(source),
      result,
      elapsedMs: Date.now() - started,
    })
  }

  const tryStart = (): void => {
    while (Date.now() < deadline && inFlight.size < maxParallel && queue.length > 0) {
      const pickIndex = queue.findIndex((source) => !hostsInUse.has(hostnameFromSourceUrl(source.url)))
      if (pickIndex === -1) break

      const [source] = queue.splice(pickIndex, 1)
      const host = hostnameFromSourceUrl(source.url)
      if (host) hostsInUse.add(host)
      const job: Promise<void> = runSource(source).finally(() => {
        if (host) hostsInUse.delete(host)
        inFlight.delete(job)
      })
      inFlight.add(job)
    }
  }

  tryStart()
  while (inFlight.size > 0) {
    await Promise.race(inFlight)
    tryStart()
  }

  if (queue.length > 0) {
    console.info(`Event sync stopped at time budget with ${queue.length} source(s) remaining`)
  }

  return summary
}
