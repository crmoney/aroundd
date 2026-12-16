import { authorKey, authorSlug } from './authorNormalize'
import { type RatingAverages } from './reviewScores'
import { fetchVisitorGeo, HOMEPAGE_AUTHOR_NEAR_MILES } from './geo'
import {
  getFallbackHomeEvents,
  getPublicEvents,
  getUpcomingEventsNear,
} from './events'
import { findMetroAreaContaining } from './metroAreas'
import { resolveShopCoverPhoto, shopHasRealCoverPhoto } from './shopCoverPhoto'
import {
  fetchShopReviewStatsMap,
  latestReviewPhotoUrlFromStats,
  statsToRatingAverages,
} from './shopReviewStats'
import type { ShopEventWithShop } from './eventTypes'
import { getShopListings, type ShopListing } from './shops'

const HOME_EVENTS_MAX = 6

const FAVORITES_MAX = 6
/** Home “Shops people love” requires at least this many shops with real photos. */
const FAVORITES_MIN = 4
const MIN_CITY_STRIP_SHOPS = 2
const STRIP_CITY_LIMIT = 12
const MIN_POPULAR_CITIES = 2

export type CityCount = {
  city: string
  count: number
}

export type HomeFavoriteShop = ShopListing & {
  averages: RatingAverages | null
  coverPhotoUrl: string | null
}

export type HomeFeaturedAuthor = {
  name: string
  slug: string
}

export type HomepageData = {
  shops: ShopListing[]
  popularCities: CityCount[]
  stripCities: string[]
  favorites: HomeFavoriteShop[]
  featuredAuthors: HomeFeaturedAuthor[]
  averagesByShopId: Map<string, RatingAverages>
  upcomingEvents: ShopEventWithShop[]
  homeEventsCityLabel: string | null
  homeEventsAreaLabel: string | null
}

export function buildCityShopsUrl(city: string): string {
  return `/shops?q=${encodeURIComponent(city)}`
}

function countShopsByCity(shops: ShopListing[]): Map<string, number> {
  const counts = new Map<string, number>()

  for (const shop of shops) {
    const city = shop.city?.trim()
    if (!city) continue
    counts.set(city, (counts.get(city) ?? 0) + 1)
  }

  return counts
}

async function buildFavoritesWithRealPhotos(
  shops: ShopListing[],
  averagesByShopId: Map<string, RatingAverages>,
  statsMap: Awaited<ReturnType<typeof fetchShopReviewStatsMap>>,
): Promise<HomeFavoriteShop[]> {
  const reviewed = shops
    .filter((shop) => shop.reviewCount > 0 && shop.overallScore != null)
    .sort((a, b) => (b.overallScore ?? 0) - (a.overallScore ?? 0))

  const seenIds = new Set<string>()
  const seenNames = new Set<string>()
  const selected: HomeFavoriteShop[] = []

  for (const shop of reviewed) {
    const reviewPhoto = latestReviewPhotoUrlFromStats(statsMap.get(shop.id))
    if (!shopHasRealCoverPhoto(shop, reviewPhoto)) continue
    const nameKey = shop.name.trim().toLowerCase()
    if (seenIds.has(shop.id) || (nameKey && seenNames.has(nameKey))) continue
    seenIds.add(shop.id)
    if (nameKey) seenNames.add(nameKey)
    selected.push({
      ...shop,
      averages: averagesByShopId.get(shop.id) ?? null,
      coverPhotoUrl: resolveShopCoverPhoto(shop, reviewPhoto).url,
    })
    if (selected.length >= FAVORITES_MAX) break
  }

  return selected
}

function collectAuthorsFromEvents(
  events: ShopEventWithShop[],
  into: HomeFeaturedAuthor[],
  seen: Set<string>,
  maxCount?: number,
): void {
  for (const event of events) {
    for (const person of event.people ?? []) {
      const name = person.trim()
      if (!name) continue
      const key = authorKey(name)
      if (!key || seen.has(key)) continue
      seen.add(key)
      into.push({ name, slug: authorSlug(name) })
      if (maxCount != null && into.length >= maxCount) return
    }
  }
}

async function fetchLocalAuthorEvents(
  geo: { lat: number; lon: number },
): Promise<ShopEventWithShop[]> {
  const metro = findMetroAreaContaining(geo.lat, geo.lon)
  if (metro) {
    const metroEvents = await getPublicEvents({
      areaSlug: metro.slug,
      dateRange: '30days',
      limit: 120,
    }).catch(() => [])
    if (metroEvents.length > 0) return metroEvents
  }

  return getPublicEvents({
    near: { lat: geo.lat, lng: geo.lon, radiusMiles: HOMEPAGE_AUTHOR_NEAR_MILES },
    dateRange: '30days',
    limit: 120,
  }).catch(() => [])
}

async function buildFeaturedAuthors(
  geo: { lat: number; lon: number } | null,
  limit = 6,
): Promise<{ authors: HomeFeaturedAuthor[]; localAuthorCount: number }> {
  const seen = new Set<string>()
  const localAuthors: HomeFeaturedAuthor[] = []

  if (geo?.lat != null && geo.lon != null) {
    const localEvents = await fetchLocalAuthorEvents(geo)
    collectAuthorsFromEvents(localEvents, localAuthors, seen)
  }

  const featured = [...localAuthors]
  if (featured.length < limit) {
    const nationwide = await getPublicEvents({ dateRange: '30days', limit: 120 }).catch(() => [])
    collectAuthorsFromEvents(nationwide, featured, seen, limit)
  }

  return {
    authors: featured.slice(0, limit),
    localAuthorCount: localAuthors.length,
  }
}

export async function getHomepageData(): Promise<HomepageData> {
  const [shops, statsMap] = await Promise.all([
    getShopListings(),
    fetchShopReviewStatsMap().catch(() => new Map()),
  ])

  let upcomingEvents: ShopEventWithShop[] = []
  let homeEventsCityLabel: string | null = null
  let homeEventsAreaLabel: string | null = null
  const geo = await fetchVisitorGeo().catch(() => null)
  if (geo?.country === 'US' && geo.lat != null && geo.lon != null) {
    const metro = findMetroAreaContaining(geo.lat, geo.lon)
    if (metro) {
      upcomingEvents = await getPublicEvents({
        areaSlug: metro.slug,
        dateRange: 'week',
        limit: HOME_EVENTS_MAX,
      }).catch(() => [])
      if (upcomingEvents.length > 0) {
        homeEventsAreaLabel = metro.name
      }
    }
    if (upcomingEvents.length === 0) {
      upcomingEvents = await getUpcomingEventsNear(geo.lat, geo.lon, {
        dateRange: 'week',
        limit: HOME_EVENTS_MAX,
      }).catch(() => [])
      if (upcomingEvents.length > 0) {
        homeEventsCityLabel = geo.city
      }
    }
  }
  if (upcomingEvents.length < 3) {
    const fallback = await getFallbackHomeEvents(HOME_EVENTS_MAX).catch(() => ({
      events: [] as ShopEventWithShop[],
      cityLabel: null,
    }))
    upcomingEvents = fallback.events
    homeEventsCityLabel = fallback.cityLabel
  }

  const averagesByShopId = new Map<string, RatingAverages>()
  for (const [shopId, stats] of statsMap) {
    if (stats.review_count > 0) {
      averagesByShopId.set(shopId, statsToRatingAverages(stats))
    }
  }

  const cityCounts = countShopsByCity(shops)

  const popularCities = [...cityCounts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 3)
    .map(([city, count]) => ({ city, count }))

  const stripCities = [...cityCounts.entries()]
    .filter(([, count]) => count >= MIN_CITY_STRIP_SHOPS)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, STRIP_CITY_LIMIT)
    .map(([city]) => city)

  const visitorGeo =
    geo?.country === 'US' && geo.lat != null && geo.lon != null
      ? { lat: geo.lat, lon: geo.lon }
      : null

  const [favorites, featuredAuthorResult] = await Promise.all([
    buildFavoritesWithRealPhotos(shops, averagesByShopId, statsMap),
    buildFeaturedAuthors(visitorGeo),
  ])
  const featuredAuthors = featuredAuthorResult.authors

  return {
    shops,
    popularCities,
    stripCities,
    favorites,
    featuredAuthors,
    averagesByShopId,
    upcomingEvents,
    homeEventsCityLabel,
    homeEventsAreaLabel,
  }
}

export function shouldShowPopularCities(cities: CityCount[]): boolean {
  return cities.length >= MIN_POPULAR_CITIES
}

export function shouldShowCityStrip(cities: string[]): boolean {
  return cities.length >= 2
}

export function shouldShowHomeFavorites(favorites: HomeFavoriteShop[]): boolean {
  return favorites.length >= FAVORITES_MIN
}
