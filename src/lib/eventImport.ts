import { readJsonResponse, serverErrorMessage } from './apiResponse'
import { utcIsoToZonedParts } from './eventDateTime'
import { formatImportedOfferPrice } from './eventPrice'
import { timezoneFromShopState } from './eventTimezone'
import type { ShopEventStatus } from './eventTypes'
import { buildIlikePattern, sanitizeUserFilterText } from './postgrestFilter'
import { supabase } from './supabase'
import type { ShopTagOption } from './shops'

export type ImportEventLocation = {
  name?: string
  address?: {
    street?: string
    city?: string
    region?: string
  }
}

export type ImportEventOffer = {
  price?: number | string
  priceCurrency?: string
  url?: string
}

export type ImportEventResponse = {
  url: string
  name?: string
  startDate?: string
  endDate?: string
  eventStatus?: string
  location?: ImportEventLocation
  offers?: ImportEventOffer[]
  isAccessibleForFree?: boolean
  performers?: string[]
  ogTitle?: string
  no_event_data?: boolean
  error?: string
}

const TITLE_LABEL_PREFIX =
  /^(?:author\s+event|meet\s+the\s+author|book\s+signing|story\s+time|book\s+club|listening\s+party|live\s+music|workshop|event)\s*[:\u2013-]\s*/i

export function stripImportedEventTitle(raw: string): string {
  let title = raw.trim()
  for (let i = 0; i < 3; i += 1) {
    const next = title.replace(TITLE_LABEL_PREFIX, '').trim()
    if (next === title) break
    title = next
  }
  return title
}

function normalizeShopMatchName(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^\w\s]/g, ' ')
    .replace(/\b(the|a|an|books|bookstore|book|shop|shops|store|stores|inc|llc|co)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function citiesMatch(a: string | null | undefined, b: string | null | undefined): boolean {
  const left = a?.trim().toLowerCase()
  const right = b?.trim().toLowerCase()
  if (!left || !right) return false
  return left === right || left.startsWith(right) || right.startsWith(left)
}

export async function matchShopFromImportLocation(
  locationName: string | undefined,
  city: string | undefined,
): Promise<ShopTagOption | null> {
  const nameNorm = locationName ? normalizeShopMatchName(locationName) : ''
  const cityTerm = city ? sanitizeUserFilterText(city) : ''
  if (!nameNorm || !cityTerm) return null

  const { data, error } = await supabase
    .from('shops')
    .select('id, name, city, state')
    .eq('is_closed', false)
    .eq('is_archived', false)
    .ilike('city', buildIlikePattern(cityTerm))

  if (error || !data?.length) return null

  const matches = data.filter((shop) => {
    if (!citiesMatch(shop.city, cityTerm)) return false
    const shopNorm = normalizeShopMatchName(shop.name)
    return shopNorm === nameNorm || shopNorm.includes(nameNorm) || nameNorm.includes(shopNorm)
  })

  if (matches.length !== 1) return null
  return matches[0]
}

export type ApplyImportResult = {
  formPatch: Partial<{
    shop: ShopTagOption | null
    title: string
    peopleText: string
    date: string
    startTime: string
    endTime: string
    timezone: string
    is_free: boolean
    price_text: string
    event_url: string
    status: ShopEventStatus
  }>
  filled: string[]
  missing: string[]
  matchedShop: ShopTagOption | null
  locationHint: string | null
}

export function applyImportToEventForm(
  data: ImportEventResponse,
  currentTimezone: string,
): ApplyImportResult {
  const filled: string[] = []
  const missing: string[] = []
  const formPatch: ApplyImportResult['formPatch'] = {}

  const titleSource = data.name ?? data.ogTitle
  if (titleSource?.trim()) {
    formPatch.title = stripImportedEventTitle(titleSource)
    filled.push('Title')
  } else {
    missing.push('Title')
  }

  if (data.url) {
    formPatch.event_url = data.url
    filled.push('Event link')
  }

  if (data.performers?.length) {
    formPatch.peopleText = data.performers.slice(0, 10).join(', ')
    filled.push('People')
  }

  const offer = data.offers?.[0]
  const offerPrice = offer?.price
  const priceNum =
    offerPrice != null && offerPrice !== ''
      ? Number.parseFloat(String(offerPrice))
      : Number.NaN
  const free =
    data.isAccessibleForFree === true ||
    (Number.isFinite(priceNum) && priceNum === 0)

  formPatch.is_free = free
  if (free) {
    filled.push('Free')
  } else {
    const priceText = formatImportedOfferPrice(offer?.price, offer?.priceCurrency)
    if (priceText) {
      formPatch.price_text = priceText.startsWith('$') ? priceText.slice(1) : priceText
      filled.push('Price')
    } else {
      missing.push('Price')
    }
  }

  if (data.eventStatus?.toLowerCase().includes('cancelled')) {
    formPatch.status = 'cancelled'
    filled.push('Status (cancelled)')
  }

  let timezone = currentTimezone
  if (data.startDate) {
    const parts = utcIsoToZonedParts(data.startDate, timezone)
    formPatch.date = parts.date
    formPatch.startTime = parts.time
    filled.push('Date & start time')
  } else {
    missing.push('Date & start time')
  }

  if (data.endDate) {
    const endParts = utcIsoToZonedParts(data.endDate, timezone)
    formPatch.endTime = endParts.time
    filled.push('End time')
  }

  const locationName = data.location?.name?.trim()
  const locationCity = data.location?.address?.city?.trim()
  const locationHint =
    locationName || locationCity
      ? [locationName, locationCity].filter(Boolean).join(', ')
      : null

  return {
    formPatch,
    filled,
    missing,
    matchedShop: null,
    locationHint,
  }
}

export async function applyImportWithShopMatch(
  data: ImportEventResponse,
  currentTimezone: string,
): Promise<ApplyImportResult> {
  const shop = await matchShopFromImportLocation(
    data.location?.name,
    data.location?.address?.city,
  )
  const timezone =
    shop?.state != null ? timezoneFromShopState(shop.state) : currentTimezone
  const base = applyImportToEventForm(data, timezone)

  if (shop) {
    base.matchedShop = shop
    base.formPatch.shop = shop
    base.formPatch.timezone = timezone
    if (!base.filled.includes('Shop')) base.filled.push('Shop')
    base.missing = base.missing.filter((item) => item !== 'Shop')
  } else {
    if (!base.missing.includes('Shop')) base.missing.push('Shop')
  }

  return base
}

export async function fetchImportEventFromUrl(
  url: string,
  accessToken: string,
): Promise<ImportEventResponse> {
  const response = await fetch('/api/import-event', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ url: url.trim() }),
  })

  const payload = await readJsonResponse<ImportEventResponse>(response)

  if (!response.ok) {
    if (!payload) {
      throw new Error(serverErrorMessage(response.status))
    }
    const code = payload.error ?? 'fetch_failed'
    throw new Error(code)
  }

  if (!payload) {
    throw new Error(serverErrorMessage(response.status))
  }

  if (payload.no_event_data && payload.error === 'no_event_data') {
    return payload
  }

  return payload
}

export function importErrorMessage(code: string): string {
  if (code.startsWith('Server error (status')) {
    return code
  }
  switch (code) {
    case 'blocked_url':
      return 'That URL is not allowed.'
    case 'timeout':
      return 'The page took too long to load.'
    case 'not_html':
      return 'The page is not HTML.'
    case 'no_event_data':
      return 'No structured event data found on that page.'
    case 'fetch_failed':
      return 'Could not fetch that page.'
    case 'unauthorized':
      return 'Sign in again to import events.'
    case 'forbidden':
      return 'You do not have permission to import events.'
    default:
      return 'Import failed. Try again or fill in manually.'
  }
}

/** Hide "with …" when every performer name already appears in the title. */
export function shouldShowEventPeopleLine(title: string, people: string[]): boolean {
  if (people.length === 0) return false
  const titleLower = title.toLowerCase()
  return !people.every((person) => titleLower.includes(person.trim().toLowerCase()))
}
