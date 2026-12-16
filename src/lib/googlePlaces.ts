import { formatHoursForStorage } from './shopHours'

const PLACES_BASE = 'https://places.googleapis.com/v1'

const US_CENTER = { latitude: 39.8283, longitude: -98.5795 }
const US_BIAS_RADIUS_METERS = 50_000

export type PlaceSuggestion = {
  placeId: string
  primaryText: string
  secondaryText: string
  fullText: string
}

export type PlaceDetails = {
  placeId: string
  name: string
  address: string
  lat: number
  lng: number
  city: string | null
  state: string | null
  phone: string | null
  hours: string | null
  photoUrl: string | null
}

type AddressComponent = {
  longText?: string
  shortText?: string
  types?: string[]
}

function parseCityState(components: AddressComponent[] | undefined): {
  city: string | null
  state: string | null
} {
  if (!components?.length) {
    return { city: null, state: null }
  }

  let city: string | null = null
  let state: string | null = null

  for (const component of components) {
    const types = component.types ?? []

    if (
      !city &&
      (types.includes('locality') ||
        types.includes('postal_town') ||
        types.includes('sublocality'))
    ) {
      city = component.longText ?? component.shortText ?? null
    }

    if (!state && types.includes('administrative_area_level_1')) {
      state = component.shortText ?? component.longText ?? null
    }
  }

  return { city, state }
}

function getApiKey(): string {
  const key = import.meta.env.VITE_GOOGLE_PLACES_API_KEY
  if (!key) {
    throw new Error('Missing VITE_GOOGLE_PLACES_API_KEY')
  }
  return key
}

export function createSessionToken(): string {
  return crypto.randomUUID()
}

export type LocationCoordinates = {
  placeId: string
  label: string
  lat: number
  lng: number
}

const LOCATION_PRIMARY_TYPES = [
  'locality',
  'administrative_area_level_1',
  'administrative_area_level_2',
  'postal_code',
  'country',
] as const

export async function autocompleteLocations(
  input: string,
  sessionToken: string,
): Promise<PlaceSuggestion[]> {
  if (!input.trim()) return []

  const response = await fetch(`${PLACES_BASE}/places:autocomplete`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': getApiKey(),
      'X-Goog-FieldMask':
        'suggestions.placePrediction.placeId,suggestions.placePrediction.text,suggestions.placePrediction.structuredFormat',
    },
    body: JSON.stringify({
      input,
      sessionToken,
      includedPrimaryTypes: [...LOCATION_PRIMARY_TYPES],
      includedRegionCodes: ['us'],
      locationBias: {
        circle: {
          center: US_CENTER,
          radius: US_BIAS_RADIUS_METERS,
        },
      },
    }),
  })

  if (!response.ok) {
    const message = await response.text()
    throw new Error(message || 'Location autocomplete failed')
  }

  const data = (await response.json()) as {
    suggestions?: Array<{
      placePrediction?: {
        placeId?: string
        text?: { text?: string }
        structuredFormat?: {
          mainText?: { text?: string }
          secondaryText?: { text?: string }
        }
      }
    }>
  }

  return (data.suggestions ?? [])
    .map((suggestion) => suggestion.placePrediction)
    .filter((prediction): prediction is NonNullable<typeof prediction> =>
      Boolean(prediction?.placeId),
    )
    .map((prediction) => ({
      placeId: prediction.placeId!,
      primaryText:
        prediction.structuredFormat?.mainText?.text ??
        prediction.text?.text ??
        'Unknown location',
      secondaryText: prediction.structuredFormat?.secondaryText?.text ?? '',
      fullText: prediction.text?.text ?? prediction.placeId!,
    }))
}

export async function fetchLocationCoordinates(
  placeId: string,
  fallbackLabel: string,
  sessionToken: string,
): Promise<LocationCoordinates> {
  const params = new URLSearchParams({ sessionToken })
  const response = await fetch(
    `${PLACES_BASE}/places/${encodeURIComponent(placeId)}?${params.toString()}`,
    {
      headers: {
        'X-Goog-Api-Key': getApiKey(),
        'X-Goog-FieldMask': 'id,formattedAddress,location',
      },
    },
  )

  if (!response.ok) {
    const message = await response.text()
    throw new Error(message || 'Location details request failed')
  }

  const data = (await response.json()) as {
    id?: string
    formattedAddress?: string
    location?: { latitude?: number; longitude?: number }
  }

  const lat = data.location?.latitude
  const lng = data.location?.longitude

  if (lat == null || lng == null) {
    throw new Error('Could not determine coordinates for this location')
  }

  return {
    placeId: data.id ?? placeId,
    label: data.formattedAddress ?? fallbackLabel,
    lat,
    lng,
  }
}

export async function resolveSearchTermToLocation(
  input: string,
): Promise<LocationCoordinates | null> {
  const trimmed = input.trim()
  if (!trimmed) return null

  const sessionToken = createSessionToken()
  const suggestions = await autocompleteLocations(trimmed, sessionToken)
  if (suggestions.length === 0) return null

  const topSuggestion = suggestions[0]
  return fetchLocationCoordinates(
    topSuggestion.placeId,
    topSuggestion.fullText,
    sessionToken,
  )
}

export async function autocompletePlaces(
  input: string,
  sessionToken: string,
): Promise<PlaceSuggestion[]> {
  if (!input.trim()) return []

  const response = await fetch(`${PLACES_BASE}/places:autocomplete`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': getApiKey(),
      'X-Goog-FieldMask':
        'suggestions.placePrediction.placeId,suggestions.placePrediction.text,suggestions.placePrediction.structuredFormat',
    },
    body: JSON.stringify({
      input,
      sessionToken,
      locationBias: {
        circle: {
          center: US_CENTER,
          radius: US_BIAS_RADIUS_METERS,
        },
      },
    }),
  })

  if (!response.ok) {
    const message = await response.text()
    throw new Error(message || 'Places autocomplete failed')
  }

  const data = (await response.json()) as {
    suggestions?: Array<{
      placePrediction?: {
        placeId?: string
        text?: { text?: string }
        structuredFormat?: {
          mainText?: { text?: string }
          secondaryText?: { text?: string }
        }
      }
    }>
  }

  return (data.suggestions ?? [])
    .map((suggestion) => suggestion.placePrediction)
    .filter((prediction): prediction is NonNullable<typeof prediction> =>
      Boolean(prediction?.placeId),
    )
    .map((prediction) => ({
      placeId: prediction.placeId!,
      primaryText:
        prediction.structuredFormat?.mainText?.text ??
        prediction.text?.text ??
        'Unknown place',
      secondaryText: prediction.structuredFormat?.secondaryText?.text ?? '',
      fullText: prediction.text?.text ?? prediction.placeId!,
    }))
}

/** Preview only during Add Shop — never persist; Google Places terms forbid storing photo URLs/files. */
function buildPhotoUrl(photoName: string): string {
  const params = new URLSearchParams({
    maxHeightPx: '800',
    maxWidthPx: '800',
    key: getApiKey(),
  })
  return `${PLACES_BASE}/${photoName}/media?${params.toString()}`
}

export async function fetchPlaceDetails(
  placeId: string,
  fallbackName: string,
  sessionToken: string,
): Promise<PlaceDetails> {
  const params = new URLSearchParams({ sessionToken })
  const response = await fetch(
    `${PLACES_BASE}/places/${encodeURIComponent(placeId)}?${params.toString()}`,
    {
      headers: {
        'X-Goog-Api-Key': getApiKey(),
        'X-Goog-FieldMask':
          'id,formattedAddress,addressComponents,location,nationalPhoneNumber,regularOpeningHours,photos',
      },
    },
  )

  if (!response.ok) {
    const message = await response.text()
    throw new Error(message || 'Place details request failed')
  }

  const data = (await response.json()) as {
    id?: string
    formattedAddress?: string
    addressComponents?: AddressComponent[]
    location?: { latitude?: number; longitude?: number }
    nationalPhoneNumber?: string
    regularOpeningHours?: { weekdayDescriptions?: string[] }
    photos?: Array<{ name?: string }>
  }

  const firstPhoto = data.photos?.[0]?.name
  const { city, state } = parseCityState(data.addressComponents)

  return {
    placeId: data.id ?? placeId,
    name: fallbackName,
    address: data.formattedAddress ?? '',
    lat: data.location?.latitude ?? 0,
    lng: data.location?.longitude ?? 0,
    city,
    state,
    phone: data.nationalPhoneNumber ?? null,
    hours: formatHoursForStorage(data.regularOpeningHours?.weekdayDescriptions),
    photoUrl: firstPhoto ? buildPhotoUrl(firstPhoto) : null,
  }
}
