import type { GeoResponse } from '../../api/geo'

export const NEARBY_EVENTS_RADIUS_MILES = 25

/** Homepage featured authors: prefer events near the visitor before nationwide fill. */
export const HOMEPAGE_AUTHOR_NEAR_MILES = 50

const EARTH_RADIUS_MILES = 3958.8

export function milesBetween(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLng = toRad(lng2 - lng1)
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2
  return 2 * EARTH_RADIUS_MILES * Math.asin(Math.sqrt(a))
}

/** Approximate bounding box for a radius in miles (for DB pre-filter). */
export function boundingBoxForRadiusMiles(
  lat: number,
  lng: number,
  radiusMiles: number,
): { north: number; south: number; east: number; west: number } {
  const latDelta = radiusMiles / 69
  const lngDelta = radiusMiles / (69 * Math.max(Math.cos((lat * Math.PI) / 180), 0.01))
  return {
    north: lat + latDelta,
    south: lat - latDelta,
    east: lng + lngDelta,
    west: lng - lngDelta,
  }
}

export async function fetchVisitorGeo(): Promise<GeoResponse | null> {
  try {
    const response = await fetch('/api/geo', { credentials: 'same-origin' })
    if (!response.ok) return null
    return (await response.json()) as GeoResponse
  } catch {
    return null
  }
}
