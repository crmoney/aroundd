import { eventListCutoffIso, isEventPast } from './eventDateTime'
import {
  authorKey,
  authorSlug,
  eventMatchesAuthorFollow,
  mostCommonAuthorDisplayName,
} from './authorNormalize'
import { milesBetween } from './geo'
import type { ShopEventWithShop } from './eventTypes'
import { supabase } from './supabase'

const UPCOMING_AUTHOR_DAYS = 90

function upcomingEndIso(): string {
  const end = new Date()
  end.setDate(end.getDate() + UPCOMING_AUTHOR_DAYS)
  return end.toISOString()
}

export async function fetchUpcomingEventsMatchingAuthorKey(
  key: string,
  displayName: string,
): Promise<ShopEventWithShop[]> {
  const { data, error } = await supabase
    .from('shop_events')
    .select(
      `*, shop:shops!shop_events_shop_id_fkey (id, name, city, state, address, is_closed, is_archived, lat, lng)`,
    )
    .eq('status', 'published')
    .gte('starts_at', eventListCutoffIso())
    .lte('starts_at', upcomingEndIso())
    .order('starts_at', { ascending: true })
    .limit(800)

  if (error) throw new Error(error.message || 'Failed to load author events')

  return (data ?? [])
    .map((row) => {
      const shop = row.shop as ShopEventWithShop['shop'] | null
      if (!shop || shop.is_archived) return null
      const { shop: _s, ...event } = row
      return { ...(event as ShopEventWithShop), shop }
    })
    .filter((event): event is ShopEventWithShop => {
      if (!event) return false
      if (isEventPast(event.starts_at, event.ends_at)) return false
      return eventMatchesAuthorFollow(event, key, displayName)
    })
}

export async function resolveAuthorBySlug(slug: string): Promise<{
  authorKey: string
  displayName: string
} | null> {
  const normalizedSlug = slug.trim().toLowerCase()
  if (!normalizedSlug) return null

  const targetKey = authorKey(normalizedSlug.replace(/-/g, ' '))
  if (!targetKey) return null

  const { data, error } = await supabase
    .from('shop_events')
    .select('title, people, shop:shops!inner(is_archived)')
    .eq('status', 'published')
    .gte('starts_at', eventListCutoffIso())
    .lte('starts_at', upcomingEndIso())
    .limit(800)

  if (error) throw new Error(error.message || 'Failed to resolve author')

  const peoplePool: string[] = []
  for (const row of data ?? []) {
    const shopRaw = row.shop as { is_archived?: boolean } | { is_archived?: boolean }[] | null
    const shop = Array.isArray(shopRaw) ? shopRaw[0] : shopRaw
    if (shop?.is_archived) continue
    for (const person of (row.people as string[]) ?? []) {
      if (!person.trim()) continue
      if (authorKey(person) === targetKey || authorSlug(person) === normalizedSlug) {
        peoplePool.push(person.trim())
      }
    }
  }

  const displayName =
    mostCommonAuthorDisplayName(peoplePool, targetKey) ??
    normalizedSlug
      .split('-')
      .filter(Boolean)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ')

  const events = await fetchUpcomingEventsMatchingAuthorKey(targetKey, displayName)
  if (events.length === 0) return null

  return { authorKey: targetKey, displayName }
}

export function sortAuthorEventsByProximity(
  events: ShopEventWithShop[],
  lat: number | null | undefined,
  lng: number | null | undefined,
): ShopEventWithShop[] {
  if (lat == null || lng == null) return events
  return [...events].sort((a, b) => {
    const shopA = a.shop as ShopEventWithShop['shop'] & { lat?: number | null; lng?: number | null }
    const shopB = b.shop as ShopEventWithShop['shop'] & { lat?: number | null; lng?: number | null }
    const distA =
      shopA.lat != null && shopA.lng != null
        ? milesBetween(lat, lng, shopA.lat, shopA.lng)
        : Number.POSITIVE_INFINITY
    const distB =
      shopB.lat != null && shopB.lng != null
        ? milesBetween(lat, lng, shopB.lat, shopB.lng)
        : Number.POSITIVE_INFINITY
    if (distA !== distB) return distA - distB
    return a.starts_at.localeCompare(b.starts_at)
  })
}

export async function listAuthorSlugsForSitemap(): Promise<string[]> {
  const { data, error } = await supabase
    .from('shop_events')
    .select('people, shop:shops!inner(is_archived)')
    .eq('status', 'published')
    .gte('starts_at', eventListCutoffIso())
    .lte('starts_at', upcomingEndIso())

  if (error) throw new Error(error.message)

  const slugs = new Set<string>()
  for (const row of data ?? []) {
    const shopRaw = row.shop as { is_archived?: boolean } | null
    if (shopRaw && 'is_archived' in shopRaw && shopRaw.is_archived) continue
    for (const person of (row.people as string[]) ?? []) {
      const slug = authorSlug(person)
      if (slug) slugs.add(slug)
    }
  }
  return [...slugs].sort()
}

/** Person search on homepage — link target author page when name is clear. */
export function authorPagePathForSearchName(name: string): string {
  return `/authors/${authorSlug(name)}`
}
