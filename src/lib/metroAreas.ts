import { milesBetween } from './geo'

export type MetroArea = {
  name: string
  slug: string
  lat: number
  lng: number
  radiusMiles: number
}

/** Metro centers for popular area cards and geo default matching. */
export const METRO_AREAS: MetroArea[] = [
  { name: 'New York City', slug: 'new-york-city', lat: 40.758, lng: -73.9855, radiusMiles: 25 },
  { name: 'Los Angeles area', slug: 'los-angeles', lat: 34.0522, lng: -118.2437, radiusMiles: 25 },
  { name: 'Bay Area', slug: 'bay-area', lat: 37.7749, lng: -122.4194, radiusMiles: 25 },
  { name: 'Chicago area', slug: 'chicago', lat: 41.8781, lng: -87.6298, radiusMiles: 25 },
  { name: 'Atlanta area', slug: 'atlanta', lat: 33.749, lng: -84.388, radiusMiles: 25 },
  { name: 'Philadelphia area', slug: 'philadelphia', lat: 39.9526, lng: -75.1652, radiusMiles: 25 },
  { name: 'Washington DC area', slug: 'washington-dc', lat: 38.9072, lng: -77.0369, radiusMiles: 25 },
  { name: 'Miami area', slug: 'miami', lat: 25.7617, lng: -80.1918, radiusMiles: 25 },
  { name: 'San Diego area', slug: 'san-diego', lat: 32.7157, lng: -117.1611, radiusMiles: 25 },
  { name: 'Denver area', slug: 'denver', lat: 39.7392, lng: -104.9903, radiusMiles: 25 },
  { name: 'Savannah', slug: 'savannah', lat: 32.0809, lng: -81.0912, radiusMiles: 25 },
  { name: 'Charleston', slug: 'charleston', lat: 32.7765, lng: -79.9311, radiusMiles: 25 },
]

export function getMetroAreaBySlug(slug: string): MetroArea | undefined {
  const normalized = slug.trim().toLowerCase()
  return METRO_AREAS.find((area) => area.slug === normalized)
}

/** True when a point is within the metro's configured radius from its center. */
export function findMetroAreaContaining(lat: number, lng: number): MetroArea | undefined {
  for (const area of METRO_AREAS) {
    if (milesBetween(lat, lng, area.lat, area.lng) <= area.radiusMiles) {
      return area
    }
  }
  return undefined
}
