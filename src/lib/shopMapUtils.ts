import type { ShopListing, MapBounds } from './shops'

export const DEFAULT_MAP_CENTER = { lat: 39.8283, lng: -98.5795 }

/** Continental US — default home map preview framing (SW / NE corners). */
export const CONTINENTAL_US_BOUNDS = {
  south: 24.5,
  west: -125,
  north: 49.5,
  east: -66.5,
}

export const EMBEDDED_MAP_FIT_PADDING_PX = 24
export const EMBEDDED_MAP_FIT_PADDING_MOBILE_PX = 40
export const EMBEDDED_MAP_MOBILE_BREAKPOINT_PX = 600

export function getEmbeddedMapFitPaddingPx(): number {
  if (typeof window === 'undefined') return EMBEDDED_MAP_FIT_PADDING_PX
  return window.matchMedia(`(max-width: ${EMBEDDED_MAP_MOBILE_BREAKPOINT_PX}px)`).matches
    ? EMBEDDED_MAP_FIT_PADDING_MOBILE_PX
    : EMBEDDED_MAP_FIT_PADDING_PX
}

export const BRAND_SHOP_MARKER_TEAL = '#1B4F63'

export function isWithinContinentalUs(lat: number, lng: number): boolean {
  return (
    lat <= CONTINENTAL_US_BOUNDS.north &&
    lat >= CONTINENTAL_US_BOUNDS.south &&
    lng >= CONTINENTAL_US_BOUNDS.west &&
    lng <= CONTINENTAL_US_BOUNDS.east
  )
}

export function getLocationShortName(location: {
  label: string
  shortName?: string
}): string {
  const shortName = location.shortName?.trim()
  if (shortName) return shortName

  const firstPart = location.label.split(',')[0]?.trim()
  return firstPart || location.label
}
export const DEFAULT_MAP_ZOOM = 4

export function isMappableShop(shop: ShopListing): boolean {
  return shop.lat != null && shop.lng != null
}

export function getMarkerColor(score: number | null): string {
  if (score == null) return '#9ca3af'
  if (score >= 4.0) return '#16a34a'
  if (score >= 2.5) return '#d97706'
  return '#dc2626'
}

export function createMarkerIcon(
  color: string,
  mapsApi: typeof google.maps,
  size: 'default' | 'compact' = 'default',
): google.maps.Icon {
  const dim = size === 'compact' ? 22 : 28
  const r = size === 'compact' ? 8 : 11
  const stroke = size === 'compact' ? 2 : 2.5
  const anchor = dim / 2
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${dim}" height="${dim}" viewBox="0 0 ${dim} ${dim}"><circle cx="${anchor}" cy="${anchor}" r="${r}" fill="${color}" stroke="#ffffff" stroke-width="${stroke}"/></svg>`
  return {
    url: `data:image/svg+xml,${encodeURIComponent(svg)}`,
    scaledSize: new mapsApi.Size(dim, dim),
    anchor: new mapsApi.Point(anchor, anchor),
  }
}

export function fitMapToContinentalUs(
  map: google.maps.Map,
  mapsApi: typeof google.maps,
  padding: number = EMBEDDED_MAP_FIT_PADDING_PX,
): void {
  const bounds = new mapsApi.LatLngBounds(
    { lat: CONTINENTAL_US_BOUNDS.south, lng: CONTINENTAL_US_BOUNDS.west },
    { lat: CONTINENTAL_US_BOUNDS.north, lng: CONTINENTAL_US_BOUNDS.east },
  )

  const apply = () => {
    mapsApi.event.trigger(map, 'resize')
    map.fitBounds(bounds, padding)
  }

  requestAnimationFrame(() => {
    requestAnimationFrame(apply)
  })
}

export function computeMapCenter(shops: ShopListing[]): google.maps.LatLngLiteral {
  const mappable = shops.filter(isMappableShop)
  if (mappable.length === 0) return DEFAULT_MAP_CENTER

  const totals = mappable.reduce(
    (acc, shop) => ({
      lat: acc.lat + (shop.lat ?? 0),
      lng: acc.lng + (shop.lng ?? 0),
    }),
    { lat: 0, lng: 0 },
  )

  return {
    lat: totals.lat / mappable.length,
    lng: totals.lng / mappable.length,
  }
}

export function mapBoundsFromGoogle(bounds: google.maps.LatLngBounds): MapBounds {
  const ne = bounds.getNorthEast()
  const sw = bounds.getSouthWest()
  return {
    north: ne.lat(),
    south: sw.lat(),
    east: ne.lng(),
    west: sw.lng(),
  }
}

export function boundsKey(bounds: MapBounds): string {
  return [
    bounds.north.toFixed(5),
    bounds.east.toFixed(5),
    bounds.south.toFixed(5),
    bounds.west.toFixed(5),
  ].join(',')
}

export function fallbackMapZoom(center: google.maps.LatLngLiteral): number {
  if (center.lat === DEFAULT_MAP_CENTER.lat && center.lng === DEFAULT_MAP_CENTER.lng) {
    return DEFAULT_MAP_ZOOM
  }
  return 10
}

const EARTH_RADIUS_MILES = 3958.8

export function haversineDistanceMiles(
  from: google.maps.LatLngLiteral,
  to: google.maps.LatLngLiteral,
): number {
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180
  const latDelta = toRadians(to.lat - from.lat)
  const lngDelta = toRadians(to.lng - from.lng)
  const fromLat = toRadians(from.lat)
  const toLat = toRadians(to.lat)

  const a =
    Math.sin(latDelta / 2) ** 2 +
    Math.cos(fromLat) * Math.cos(toLat) * Math.sin(lngDelta / 2) ** 2

  return 2 * EARTH_RADIUS_MILES * Math.asin(Math.sqrt(a))
}

export function filterShopsWithinRadius(
  shops: ShopListing[],
  center: google.maps.LatLngLiteral,
  radiusMiles: number,
): ShopListing[] {
  return shops.filter((shop) => {
    if (!isMappableShop(shop)) return false
    return (
      haversineDistanceMiles(center, { lat: shop.lat!, lng: shop.lng! }) <= radiusMiles
    )
  })
}

export function filterShopsByBounds(
  shops: ShopListing[],
  bounds: MapBounds,
): ShopListing[] {
  return shops.filter((shop) => {
    if (!isMappableShop(shop)) return false
    const lat = shop.lat!
    const lng = shop.lng!
    return (
      lat <= bounds.north &&
      lat >= bounds.south &&
      lng <= bounds.east &&
      lng >= bounds.west
    )
  })
}

export function fitMapToShopResults(
  map: google.maps.Map,
  shops: ShopListing[],
  mapsApi: typeof google.maps,
  padding = 48,
): void {
  const mappable = shops.filter(isMappableShop)
  if (mappable.length === 0) return

  if (mappable.length === 1) {
    map.setCenter({ lat: mappable[0].lat!, lng: mappable[0].lng! })
    map.setZoom(15)
    return
  }

  const bounds = new mapsApi.LatLngBounds()
  for (const shop of mappable) {
    bounds.extend({ lat: shop.lat!, lng: shop.lng! })
  }
  map.fitBounds(bounds, padding)
}

export function fitMapToRadiusSearch(
  map: google.maps.Map,
  center: google.maps.LatLngLiteral,
  radiusMiles: number,
  shops: ShopListing[],
  mapsApi: typeof google.maps,
  padding = 48,
): void {
  const bounds = new mapsApi.LatLngBounds()
  bounds.extend(center)

  const circle = new mapsApi.Circle({
    center,
    radius: radiusMiles * 1609.344,
  })
  const circleBounds = circle.getBounds()
  if (circleBounds) bounds.union(circleBounds)

  for (const shop of shops.filter(isMappableShop)) {
    bounds.extend({ lat: shop.lat!, lng: shop.lng! })
  }

  map.fitBounds(bounds, padding)
}

export function formatScoreLabel(score: number | null): string {
  if (score == null) return 'No reviews yet'
  return `${score.toFixed(1)} / 5`
}

export function buildInfoWindowContent(shop: ShopListing): string {
  const score = formatScoreLabel(shop.overallScore)
  return `
    <div class="map-info-window">
      <strong>${escapeHtml(shop.name)}</strong>
      <p>${escapeHtml(score)}</p>
      <a href="/shops/${shop.id}">View shop</a>
    </div>
  `
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}
