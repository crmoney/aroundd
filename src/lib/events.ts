import type { PostgrestError } from '@supabase/supabase-js'
import { NEARBY_EVENTS_RADIUS_MILES } from './geo'
import {
  EVENT_CITY_LIST_WINDOW_DAYS,
  eventCitySlug,
  parseEventCitySlug,
  shopMatchesEventCitySlug,
  slugifyCity,
} from './eventCity'
import {
  countPublishedEventsNear,
  fetchPublicEventsNearRpc,
  PUBLIC_EVENTS_NEAR_MAX_RADIUS_MILES,
} from './eventsNearRpc'
import { getMetroAreaBySlug } from './metroAreas'
import { buildIlikePattern, sanitizeUserFilterText } from './postgrestFilter'
import { assertSupabaseConfigured } from './env'
import { supabase } from './supabase'
import { eventListCutoffIso, isEventPast } from './eventDateTime'
import { htmlToPlainText, plainParagraphsOrNull, plainTextOrNull } from './plainText'
import type {
  AdminShopEvent,
  ShopEvent,
  ShopEventInput,
  ShopEventStatus,
  ShopEventType,
  ShopEventWithShop,
} from './eventTypes'

const SHOP_SELECT =
  'id, name, city, state, address, google_place_id, is_closed, is_archived'

function formatSupabaseError(error: PostgrestError, fallback: string): string {
  return error.message || fallback
}

function dropPastListedEvents(events: ShopEventWithShop[]): ShopEventWithShop[] {
  return events.filter((event) => !isEventPast(event.starts_at, event.ends_at))
}

function buildEventSelect(cityFilter?: string): string {
  const join = cityFilter?.trim()
    ? `shop:shops!inner (${SHOP_SELECT})`
    : `shop:shops!shop_events_shop_id_fkey (${SHOP_SELECT})`
  return `*, ${join}`
}

export type PublicEventsFilters = {
  city?: string
  citySlug?: string
  type?: ShopEventType
  freeOnly?: boolean
  shopId?: string
  personName?: string
  near?: { lat: number; lng: number; radiusMiles?: number }
  areaSlug?: string
  dateRange?: 'week' | 'weekend' | '30days'
  limit?: number
  offset?: number
}

function applyDateRangeFilter<T extends { lte: (col: string, val: string) => T; gte: (col: string, val: string) => T }>(
  query: T,
  dateRange?: PublicEventsFilters['dateRange'],
): T {
  if (dateRange === 'week') {
    const end = new Date()
    end.setDate(end.getDate() + 7)
    return query.lte('starts_at', end.toISOString())
  }
  if (dateRange === 'weekend') {
    const now = new Date()
    const day = now.getDay()
    const daysUntilSaturday = (6 - day + 7) % 7
    const saturday = new Date(now)
    saturday.setDate(now.getDate() + daysUntilSaturday)
    saturday.setHours(0, 0, 0, 0)
    const monday = new Date(saturday)
    monday.setDate(saturday.getDate() + 2)
    monday.setHours(23, 59, 59, 999)
    return query
      .gte('starts_at', saturday.toISOString())
      .lte('starts_at', monday.toISOString())
  }
  if (dateRange === '30days') {
    const end = new Date()
    end.setDate(end.getDate() + 30)
    return query.lte('starts_at', end.toISOString())
  }
  return query
}

function asEventRow(row: unknown): Record<string, unknown> {
  return row as Record<string, unknown>
}

/** Imported text can carry markup or entities; the site only ever shows plain text. */
function plainEventText<T extends ShopEvent>(event: T): T {
  return {
    ...event,
    title: htmlToPlainText(event.title),
    description: plainParagraphsOrNull(event.description),
    venue_name: plainTextOrNull(event.venue_name),
    venue_address: plainTextOrNull(event.venue_address),
    price_text: plainTextOrNull(event.price_text),
    people: Array.isArray(event.people) ? event.people.map(htmlToPlainText).filter(Boolean) : [],
  }
}

function mapEventRow(row: Record<string, unknown>): ShopEventWithShop | null {
  const shop = row.shop as ShopEventWithShop['shop'] | null
  if (!shop || shop.is_archived) return null

  const { shop: _shop, ...event } = row
  return plainEventText({
    ...(event as ShopEventWithShop),
    people_from_title: event.people_from_title === true,
    shop,
  })
}

function mapAdminEventRow(row: Record<string, unknown>): AdminShopEvent {
  const shopRaw = row.shop as AdminShopEvent['shop'] | AdminShopEvent['shop'][] | null
  const shop = Array.isArray(shopRaw) ? (shopRaw[0] ?? null) : shopRaw
  const { shop: _shop, ...event } = row
  return plainEventText({
    ...(event as AdminShopEvent),
    people_from_title: event.people_from_title === true,
    shop: shop ?? null,
  })
}

async function townForShop(shopId: string | null): Promise<string | null> {
  if (!shopId) return null
  const { data, error } = await supabase.from('shops').select('town').eq('id', shopId).maybeSingle()
  if (error) throw new Error(formatSupabaseError(error, 'Failed to load place'))
  return (data?.town as string | null | undefined) ?? null
}

function resolveNearTarget(filters: PublicEventsFilters): {
  lat: number
  lng: number
  radiusMiles: number
} | null {
  if (filters.areaSlug) {
    const metro = getMetroAreaBySlug(filters.areaSlug)
    if (!metro) return null
    return {
      lat: metro.lat,
      lng: metro.lng,
      radiusMiles: Math.min(metro.radiusMiles, PUBLIC_EVENTS_NEAR_MAX_RADIUS_MILES),
    }
  }
  if (filters.near) {
    const radius = filters.near.radiusMiles ?? NEARBY_EVENTS_RADIUS_MILES
    return {
      lat: filters.near.lat,
      lng: filters.near.lng,
      radiusMiles: Math.min(radius, PUBLIC_EVENTS_NEAR_MAX_RADIUS_MILES),
    }
  }
  return null
}

function resolveCityFilter(filters: PublicEventsFilters): string | undefined {
  if (filters.citySlug) return undefined
  if (filters.city) return sanitizeUserFilterText(filters.city)
  return undefined
}

function cityListWindowEndIso(withinDays = EVENT_CITY_LIST_WINDOW_DAYS): string {
  const end = new Date()
  end.setDate(end.getDate() + withinDays)
  return end.toISOString()
}

async function shopIdsForEventCitySlug(slug: string): Promise<string[]> {
  const { data: townShops, error: townError } = await supabase
    .from('shops')
    .select('id')
    .eq('town', slug)
    .eq('is_archived', false)
    .eq('is_closed', false)

  if (townError) throw new Error(formatSupabaseError(townError, 'Failed to resolve city shops'))
  if (townShops && townShops.length > 0) {
    return townShops.map((shop) => shop.id)
  }

  const parsed = parseEventCitySlug(slug)
  let query = supabase
    .from('shops')
    .select('id, city, state')
    .eq('is_archived', false)
    .eq('is_closed', false)

  if (parsed.stateCode) {
    query = query.eq('state', parsed.stateCode)
  }

  const { data, error } = await query
  if (error) throw new Error(formatSupabaseError(error, 'Failed to resolve city shops'))

  return (data ?? [])
    .filter((shop) => slugifyCity(shop.city ?? '') === parsed.cityPart)
    .map((shop) => shop.id)
}

export async function getPublicEvents(
  filters: PublicEventsFilters = {},
): Promise<ShopEventWithShop[]> {
  assertSupabaseConfigured()
  const limit = filters.limit ?? 30
  const offset = filters.offset ?? 0
  const citySlug = filters.citySlug?.trim()
  const city = resolveCityFilter(filters)
  const needsShopJoin = Boolean(citySlug || city)

  const nearTarget = resolveNearTarget(filters)
  if (nearTarget && !filters.personName) {
    return fetchPublicEventsNearRpc(
      nearTarget.lat,
      nearTarget.lng,
      nearTarget.radiusMiles,
      eventListCutoffIso(),
      { ...filters, limit, offset },
    )
  }

  if (citySlug && !filters.personName) {
    const shopIds = await shopIdsForEventCitySlug(citySlug)
    if (shopIds.length === 0) return []

    let query = supabase
      .from('shop_events')
      .select(buildEventSelect(' '))
      .gte('starts_at', eventListCutoffIso())
      .lte('starts_at', cityListWindowEndIso())
      .eq('status', 'published')
      .in('shop_id', shopIds)
      .order('starts_at', { ascending: true })

    if (filters.shopId) {
      query = query.eq('shop_id', filters.shopId)
    }
    if (filters.type) {
      query = query.eq('event_type', filters.type)
    }
    if (filters.freeOnly) {
      query = query.eq('is_free', true)
    }
    query = applyDateRangeFilter(query, filters.dateRange)

    const { data, error } = await query.range(offset, offset + limit - 1)
    if (error) throw new Error(formatSupabaseError(error, 'Failed to load events'))

    return dropPastListedEvents(
      (data ?? [])
        .map((row) => mapEventRow(asEventRow(row)))
        .filter(
          (event): event is ShopEventWithShop =>
            event != null &&
            shopMatchesEventCitySlug(event.shop.city, event.shop.state, citySlug),
        ),
    )
  }

  let query = supabase
    .from('shop_events')
    .select(buildEventSelect(needsShopJoin ? city || ' ' : undefined))
    .gte('starts_at', eventListCutoffIso())
    .in('status', ['published', 'cancelled'])
    .order('starts_at', { ascending: true })

  if (city) {
    query = query.ilike('shop.city', buildIlikePattern(city))
  }
  if (filters.shopId) {
    query = query.eq('shop_id', filters.shopId)
  }
  if (filters.type) {
    query = query.eq('event_type', filters.type)
  }
  if (filters.freeOnly) {
    query = query.eq('is_free', true)
  }
  query = applyDateRangeFilter(query, filters.dateRange)

  const fetchSize = filters.personName ? Math.max(limit + offset, 200) : limit
  const rangeEnd = filters.personName ? fetchSize - 1 : offset + limit - 1
  const rangeStart = filters.personName ? 0 : offset

  const { data, error } = await query.range(rangeStart, rangeEnd)
  if (error) throw new Error(formatSupabaseError(error, 'Failed to load events'))

  let rows = (data ?? [])
    .map((row) => mapEventRow(asEventRow(row)))
    .filter((event): event is ShopEventWithShop => event != null)

  if (filters.personName) {
    const term = filters.personName.trim().toLowerCase()
    rows = rows.filter((event) =>
      event.people.some((person) => person.toLowerCase().includes(term)),
    )
    rows = rows.slice(offset, offset + limit)
  }

  return dropPastListedEvents(rows)
}

export type EventCityCount = {
  city: string
  state: string | null
  count: number
  slug: string
}

export async function countEventsNearForPicker(
  lat: number,
  lng: number,
  radiusMiles: number,
  withinDays = 30,
): Promise<number> {
  const startsAfter = eventListCutoffIso()
  const end = new Date()
  end.setDate(end.getDate() + withinDays)
  return countPublishedEventsNear(lat, lng, radiusMiles, startsAfter, end.toISOString())
}

export async function getUpcomingEventCountsByCity(
  withinDays = 30,
): Promise<EventCityCount[]> {
  const end = new Date()
  end.setDate(end.getDate() + withinDays)

  const { data, error } = await supabase
    .from('shop_events')
    .select('id, starts_at, ends_at, shop:shops!inner(city, state, is_archived)')
    .gte('starts_at', eventListCutoffIso())
    .lte('starts_at', end.toISOString())
    .eq('status', 'published')

  if (error) throw new Error(formatSupabaseError(error, 'Failed to load event cities'))

  const counts = new Map<string, { city: string; state: string | null; count: number }>()
  for (const row of data ?? []) {
    if (isEventPast(String(row.starts_at), (row.ends_at as string | null) ?? null)) continue
    const shopRaw = row.shop as unknown
    const shop = (Array.isArray(shopRaw) ? shopRaw[0] : shopRaw) as {
      city: string | null
      state: string | null
      is_archived?: boolean
    } | null
    if (!shop || shop.is_archived) continue
    const city = shop.city?.trim()
    if (!city) continue
    const state = shop.state?.trim().toUpperCase() || null
    const key = `${state ?? ''}\t${city}`
    const existing = counts.get(key)
    if (existing) {
      existing.count += 1
    } else {
      counts.set(key, { city, state, count: 1 })
    }
  }

  return [...counts.values()]
    .map(({ city, state, count }) => ({
      city,
      state,
      count,
      slug: eventCitySlug(city, state),
    }))
    .sort(
      (a, b) =>
        b.count - a.count ||
        a.city.localeCompare(b.city) ||
        (a.state ?? '').localeCompare(b.state ?? ''),
    )
}

export async function getPublishedEventCountForCitySlug(
  slug: string,
  withinDays = EVENT_CITY_LIST_WINDOW_DAYS,
): Promise<number> {
  const counts = await getUpcomingEventCountsByCity(withinDays)
  return counts.find((entry) => entry.slug === slug)?.count ?? 0
}

/** Cities matching a legacy slug without a state suffix (e.g. `brooklyn`). */
export async function findEventCitiesForLegacySlug(
  legacySlug: string,
): Promise<EventCityCount[]> {
  const cityPart = parseEventCitySlug(legacySlug).cityPart
  const counts = await getUpcomingEventCountsByCity(EVENT_CITY_LIST_WINDOW_DAYS)
  return counts.filter((entry) => slugifyCity(entry.city) === cityPart)
}

export async function searchUpcomingEventsByPerson(
  query: string,
  limit = 8,
): Promise<ShopEventWithShop[]> {
  const term = sanitizeUserFilterText(query)
  if (term.length < 2) return []
  return getPublicEvents({ personName: term, limit, dateRange: '30days' })
}

export async function getUpcomingEventsNear(
  lat: number,
  lng: number,
  options: Omit<PublicEventsFilters, 'near'> = {},
): Promise<ShopEventWithShop[]> {
  return getPublicEvents({
    ...options,
    near: { lat, lng, radiusMiles: NEARBY_EVENTS_RADIUS_MILES },
  })
}

export async function getFallbackHomeEvents(limit = 3): Promise<{
  events: ShopEventWithShop[]
  cityLabel: string | null
}> {
  const cities = await getUpcomingEventCountsByCity(30)
  if (cities.length === 0) {
    return { events: [], cityLabel: null }
  }
  const top = cities[0]
  const events = await getPublicEvents({
    city: top.city,
    dateRange: 'week',
    limit,
  })
  return { events, cityLabel: top.city }
}

export async function getUpcomingEventsForHome(limit = 6): Promise<ShopEventWithShop[]> {
  return getPublicEvents({ limit, offset: 0 })
}

export async function getUpcomingEventsForShop(
  shopId: string,
  limit = 5,
): Promise<ShopEventWithShop[]> {
  return getPublicEvents({ shopId, limit, offset: 0 })
}

export async function getEventById(id: string): Promise<ShopEventWithShop | null> {
  assertSupabaseConfigured()
  const { data, error } = await supabase
    .from('shop_events')
    .select(buildEventSelect())
    .eq('id', id)
    .maybeSingle()

  if (error) throw new Error(formatSupabaseError(error, 'Failed to load event'))
  if (!data) return null
  return mapEventRow(asEventRow(data))
}

export async function getAdminEvents(): Promise<AdminShopEvent[]> {
  assertSupabaseConfigured()
  const { data, error } = await supabase
    .from('shop_events')
    .select(buildEventSelect())
    .order('starts_at', { ascending: false })

  if (error) throw new Error(formatSupabaseError(error, 'Failed to load events'))

  return (data ?? [])
    .map((row) => mapAdminEventRow(asEventRow(row)))
    .filter((event) => !event.shop?.is_archived)
}

export async function createShopEvent(
  input: ShopEventInput,
  createdBy: string,
  options?: { source?: 'manual' | 'link_import'; source_url?: string | null },
): Promise<ShopEventWithShop> {
  const town = await townForShop(input.shop_id)
  const { data, error } = await supabase
    .from('shop_events')
    .insert({
      ...input,
      town,
      created_by: createdBy,
      source: options?.source ?? 'manual',
      source_url: options?.source_url ?? null,
    })
    .select(buildEventSelect())
    .single()

  if (error) throw new Error(formatSupabaseError(error, 'Failed to create event'))
  const mapped = mapEventRow(asEventRow(data))
  if (!mapped) throw new Error('Failed to load created event')
  return mapped
}

export async function updateShopEvent(
  id: string,
  input: ShopEventInput,
  options?: { markEditedManually?: boolean },
): Promise<AdminShopEvent> {
  const town = await townForShop(input.shop_id)
  const { data, error } = await supabase
    .from('shop_events')
    .update({
      ...input,
      ...(town ? { town } : {}),
      ...(options?.markEditedManually ? { edited_manually: true } : {}),
    })
    .eq('id', id)
    .select(buildEventSelect())
    .single()

  if (error) throw new Error(formatSupabaseError(error, 'Failed to update event'))
  return mapAdminEventRow(asEventRow(data))
}

export async function setShopEventStatus(
  id: string,
  status: ShopEventStatus,
): Promise<void> {
  const { error } = await supabase.from('shop_events').update({ status }).eq('id', id)
  if (error) throw new Error(formatSupabaseError(error, 'Failed to update event status'))
}

export async function hideShopEvent(id: string): Promise<void> {
  await setShopEventStatus(id, 'hidden')
}

export async function unhideShopEvent(id: string): Promise<void> {
  await setShopEventStatus(id, 'published')
}

export async function deleteShopEvent(id: string): Promise<void> {
  const { error } = await supabase.from('shop_events').delete().eq('id', id)
  if (error) throw new Error(formatSupabaseError(error, 'Failed to delete event'))
}

export async function getUpcomingEventIdsForSitemap(): Promise<
  { id: string; updated_at: string }[]
> {
  const { data, error } = await supabase
    .from('shop_events')
    .select('id, updated_at, starts_at, ends_at, status')
    .eq('status', 'published')
    .gte('starts_at', eventListCutoffIso())
    .order('starts_at')

  if (error) throw new Error(formatSupabaseError(error, 'Failed to load events for sitemap'))

  const now = Date.now()
  return (data ?? []).filter((row) => {
    const end = row.ends_at ? new Date(row.ends_at).getTime() : new Date(row.starts_at).getTime()
    return end >= now
  }) as { id: string; updated_at: string }[]
}

export function parsePeopleInput(raw: string): string[] {
  return raw
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .slice(0, 10)
}

export function formatPeopleInput(people: string[]): string {
  return people.join(', ')
}

export function isValidEventUrl(url: string): boolean {
  const trimmed = url.trim()
  return trimmed.startsWith('http://') || trimmed.startsWith('https://')
}
