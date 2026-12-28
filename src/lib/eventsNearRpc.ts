import type { PostgrestError } from '@supabase/supabase-js'
import { supabase } from './supabase'
import { isEventPast } from './eventDateTime'
import type { ShopEventType, ShopEventWithShop } from './eventTypes'
import { htmlToPlainText, plainParagraphsOrNull } from './plainText'
import type { PublicEventsFilters } from './events'

/** Server caps in public_events_near / shops_within_miles. */
export const PUBLIC_EVENTS_NEAR_MAX_LIMIT = 100
export const PUBLIC_EVENTS_NEAR_MAX_RADIUS_MILES = 100

function formatSupabaseError(error: PostgrestError, fallback: string): string {
  return error.message || fallback
}

function dateRangeBounds(
  startsAfterDefault: string,
  dateRange?: PublicEventsFilters['dateRange'],
): { startsAfter: string; startsBefore: string | null } {
  if (dateRange === 'week') {
    const end = new Date()
    end.setDate(end.getDate() + 7)
    return { startsAfter: startsAfterDefault, startsBefore: end.toISOString() }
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
    return { startsAfter: saturday.toISOString(), startsBefore: monday.toISOString() }
  }
  if (dateRange === '30days') {
    const end = new Date()
    end.setDate(end.getDate() + 30)
    return { startsAfter: startsAfterDefault, startsBefore: end.toISOString() }
  }
  return { startsAfter: startsAfterDefault, startsBefore: null }
}

/** Maps public_events_near JSON (minimal fields) to ShopEventWithShop for shared UI. */
function mapRpcRow(raw: Record<string, unknown>): ShopEventWithShop | null {
  const shopRaw = raw.shop
  if (!shopRaw || typeof shopRaw !== 'object') return null
  const shopObj = shopRaw as Record<string, unknown>

  return {
    id: String(raw.id),
    shop_id: String(raw.shop_id),
    town: raw.town != null ? String(raw.town) : null,
    venue_name: null,
    venue_address: null,
    source_id: null,
    title: htmlToPlainText(raw.title),
    event_type: raw.event_type as ShopEventType,
    people: Array.isArray(raw.people) ? (raw.people as string[]) : [],
    starts_at: String(raw.starts_at),
    ends_at: raw.ends_at != null ? String(raw.ends_at) : null,
    timezone: String(raw.timezone),
    is_free: Boolean(raw.is_free),
    price_text: raw.price_text != null ? String(raw.price_text) : null,
    event_url: raw.event_url != null ? String(raw.event_url) : null,
    description: plainParagraphsOrNull(raw.description),
    status: raw.status as ShopEventWithShop['status'],
    source: 'manual',
    source_url: null,
    external_id: null,
    edited_manually: false,
    people_from_title: false,
    last_seen_at: null,
    created_by: null,
    created_at: raw.created_at != null ? String(raw.created_at) : String(raw.starts_at),
    updated_at: raw.updated_at != null ? String(raw.updated_at) : String(raw.starts_at),
    shop: {
      id: String(shopObj.id),
      name: String(shopObj.name),
      city: shopObj.city != null ? String(shopObj.city) : null,
      state: shopObj.state != null ? String(shopObj.state) : null,
      address: String(shopObj.address ?? ''),
      google_place_id:
        shopObj.google_place_id != null ? String(shopObj.google_place_id) : null,
      is_closed: Boolean(shopObj.is_closed),
      is_archived: false,
    },
  }
}

export async function countPublishedEventsNear(
  lat: number,
  lng: number,
  radiusMiles: number,
  startsAfter: string,
  startsBefore: string | null,
): Promise<number> {
  const { data, error } = await supabase.rpc('count_published_events_near', {
    p_lat: lat,
    p_lng: lng,
    p_radius_miles: Math.min(Math.max(radiusMiles, 0), PUBLIC_EVENTS_NEAR_MAX_RADIUS_MILES),
    p_starts_after: startsAfter,
    p_starts_before: startsBefore,
  })

  if (error) throw new Error(formatSupabaseError(error, 'Failed to count nearby events'))
  return Number(data ?? 0)
}

export async function fetchPublicEventsNearRpc(
  lat: number,
  lng: number,
  radiusMiles: number,
  startsAfter: string,
  filters: PublicEventsFilters,
): Promise<ShopEventWithShop[]> {
  const limit = Math.min(
    Math.max(filters.limit ?? 30, 0),
    PUBLIC_EVENTS_NEAR_MAX_LIMIT,
  )
  const offset = Math.max(filters.offset ?? 0, 0)
  const { startsAfter: rangeStart, startsBefore } = dateRangeBounds(startsAfter, filters.dateRange)

  const { data, error } = await supabase.rpc('public_events_near', {
    p_lat: lat,
    p_lng: lng,
    p_radius_miles: Math.min(Math.max(radiusMiles, 0), PUBLIC_EVENTS_NEAR_MAX_RADIUS_MILES),
    p_starts_after: rangeStart,
    p_starts_before: startsBefore,
    p_event_type: filters.type ?? null,
    p_free_only: filters.freeOnly ?? false,
    p_limit: limit,
    p_offset: offset,
  })

  if (error) throw new Error(formatSupabaseError(error, 'Failed to load nearby events'))

  return (data ?? [])
    .map((row: unknown) => mapRpcRow(row as Record<string, unknown>))
    .filter((event: ShopEventWithShop | null): event is ShopEventWithShop => event != null)
    .filter(
      (event: ShopEventWithShop) => !isEventPast(event.starts_at, event.ends_at),
    )
}
