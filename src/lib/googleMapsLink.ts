/** Plain Google Maps URL. Does not load the Maps JavaScript API. */
export function googleMapsSearchUrl(place: {
  name: string
  address?: string | null
  googlePlaceId?: string | null
}): string {
  const query = [place.name, place.address].filter(Boolean).join(' ')
  const params = new URLSearchParams({
    api: '1',
    query,
  })
  if (place.googlePlaceId) {
    params.set('query_place_id', place.googlePlaceId)
  }
  return `https://www.google.com/maps/search/?${params.toString()}`
}
