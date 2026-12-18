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
  website: string | null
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
  const key = import.meta.env.VITE_GOOGLE_MAPS_API_KEY
  if (!key) {
    throw new Error('Missing VITE_GOOGLE_MAPS_API_KEY')
  }
  return key
}

export function createSessionToken(): string {
  return crypto.randomUUID()
}

const THIRTY_MILES_METERS = 30 * 1609.344

export async function autocompletePlaces(
  input: string,
  sessionToken: string,
  bias?: { lat: number; lng: number },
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
      includedRegionCodes: ['us'],
      locationBias: {
        circle: {
          center: bias
            ? { latitude: bias.lat, longitude: bias.lng }
            : US_CENTER,
          radius: bias ? Math.min(THIRTY_MILES_METERS, 50_000) : US_BIAS_RADIUS_METERS,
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
        prediction.structuredFormat?.mainText?.text ?? prediction.text?.text ?? 'Unknown place',
      secondaryText: prediction.structuredFormat?.secondaryText?.text ?? '',
      fullText: prediction.text?.text ?? prediction.placeId!,
    }))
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
          'id,displayName,formattedAddress,addressComponents,location,nationalPhoneNumber,regularOpeningHours,websiteUri',
      },
    },
  )

  if (!response.ok) {
    const message = await response.text()
    throw new Error(message || 'Place details request failed')
  }

  const data = (await response.json()) as {
    id?: string
    displayName?: { text?: string }
    formattedAddress?: string
    addressComponents?: AddressComponent[]
    location?: { latitude?: number; longitude?: number }
    nationalPhoneNumber?: string
    regularOpeningHours?: { weekdayDescriptions?: string[] }
    websiteUri?: string
  }

  const { city, state } = parseCityState(data.addressComponents)

  return {
    placeId: data.id ?? placeId,
    name: data.displayName?.text?.trim() || fallbackName,
    address: data.formattedAddress ?? '',
    lat: data.location?.latitude ?? 0,
    lng: data.location?.longitude ?? 0,
    city,
    state,
    phone: data.nationalPhoneNumber ?? null,
    hours: formatHoursForStorage(data.regularOpeningHours?.weekdayDescriptions),
    website: data.websiteUri ?? null,
  }
}
