import { sanitizeUserFilterText } from './postgrestFilter'
import { isUsStateCode } from './usStates'

const EVENTS_CITY_STORAGE_KEY = 'aroundd.events.chosenCity'

export type SavedEventsCity = {
  city: string
  savedAt: number
}

/** Shared window for picker counts and city event pages. */
export const EVENT_CITY_LIST_WINDOW_DAYS = 30

/** Lowercase city slug segment: accents stripped, no apostrophes/periods, non-alnum → dashes. */
export function slugifyCity(city: string): string {
  return city
    .trim()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[''.]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

/** URL slug for a city events page: `{slugify(city)}-{state}` (state lowercase). */
export function eventCitySlug(city: string, state: string | null | undefined): string {
  const cityPart = slugifyCity(city)
  const st = state?.trim().toLowerCase()
  if (st && st.length === 2 && isUsStateCode(st)) {
    return `${cityPart}-${st}`
  }
  return cityPart
}

export function parseEventCitySlug(slug: string): { cityPart: string; stateCode: string | null } {
  const normalized = slug.trim().toLowerCase()
  const segments = normalized.split('-').filter(Boolean)
  if (segments.length >= 2) {
    const tail = segments[segments.length - 1]
    if (tail.length === 2 && isUsStateCode(tail)) {
      return { cityPart: segments.slice(0, -1).join('-'), stateCode: tail.toUpperCase() }
    }
  }
  return { cityPart: normalized, stateCode: null }
}

export function shopMatchesEventCitySlug(
  shopCity: string | null | undefined,
  shopState: string | null | undefined,
  slug: string,
): boolean {
  const parsed = parseEventCitySlug(slug)
  if (slugifyCity(shopCity ?? '') !== parsed.cityPart) return false
  if (parsed.stateCode) {
    return (shopState?.trim().toUpperCase() ?? '') === parsed.stateCode
  }
  return true
}

export function formatEventCityLabel(city: string, state: string | null | undefined): string {
  const trimmed = city.trim()
  const st = state?.trim().toUpperCase()
  if (st && isUsStateCode(st)) return `${trimmed}, ${st}`
  return trimmed
}

/** Display label from a city events URL slug (title-cased city part + state). */
export function eventCityLabelFromSlug(slug: string): string {
  const parsed = parseEventCitySlug(slug)
  const cityName = parsed.cityPart
    .split('-')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')
  if (parsed.stateCode) return `${cityName}, ${parsed.stateCode}`
  return cityName
}

/** @deprecated use slugifyCity */
export function cityToSlug(city: string): string {
  return slugifyCity(city)
}

/** @deprecated use eventCityLabelFromSlug */
export function cityLabelFromSlug(slug: string): string {
  return eventCityLabelFromSlug(slug)
}

export function citySearchTermFromSlug(slug: string): string {
  return sanitizeUserFilterText(eventCityLabelFromSlug(slug))
}

export function loadSavedEventsCity(): SavedEventsCity | null {
  try {
    const raw = localStorage.getItem(EVENTS_CITY_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as SavedEventsCity
    if (!parsed?.city?.trim()) return null
    return { city: parsed.city.trim(), savedAt: parsed.savedAt ?? 0 }
  } catch {
    return null
  }
}

export function saveEventsCity(city: string): void {
  try {
    const payload: SavedEventsCity = { city: city.trim(), savedAt: Date.now() }
    localStorage.setItem(EVENTS_CITY_STORAGE_KEY, JSON.stringify(payload))
  } catch {
    // ignore quota / private mode
  }
}

export function clearSavedEventsCity(): void {
  try {
    localStorage.removeItem(EVENTS_CITY_STORAGE_KEY)
  } catch {
    // ignore
  }
}

export function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
}

const PICKER_KEEP_KEY = 'aroundd.events.pickerKeep'
const PICKER_RETURN_KEY = 'aroundd.events.pickerReturn'

export type StoredPickerReturn =
  | { type: 'city'; label: string; slug?: string; city?: string }
  | { type: 'area'; areaSlug: string; label: string }
  | { type: 'near'; lat: number; lng: number; label: string }

export function storeEventsPickerReturn(keepLabel: string, scope: StoredPickerReturn): void {
  try {
    sessionStorage.setItem(PICKER_KEEP_KEY, keepLabel)
    sessionStorage.setItem(PICKER_RETURN_KEY, JSON.stringify(scope))
  } catch {
    // ignore
  }
}

export function loadEventsPickerKeepLabel(): string | null {
  try {
    return sessionStorage.getItem(PICKER_KEEP_KEY)?.trim() || null
  } catch {
    return null
  }
}

export function loadEventsPickerReturn(): StoredPickerReturn | null {
  try {
    const raw = sessionStorage.getItem(PICKER_RETURN_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as StoredPickerReturn
    if (!parsed?.type) return null
    return parsed
  } catch {
    return null
  }
}

export function clearEventsPickerReturn(): void {
  try {
    sessionStorage.removeItem(PICKER_KEEP_KEY)
    sessionStorage.removeItem(PICKER_RETURN_KEY)
  } catch {
    // ignore
  }
}
