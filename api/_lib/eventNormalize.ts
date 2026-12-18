export type AutoEventType =
  | 'live_music'
  | 'trivia'
  | 'comedy'
  | 'art'
  | 'market'
  | 'festival'
  | 'food_drink'
  | 'outdoors'
  | 'fitness'
  | 'community'
  | 'family'
  | 'workshop'
  | 'nightlife'
  | 'other'

const TITLE_LABEL_PREFIX =
  /^(?:live\s+music|special\s+event|workshop|event)\s*[:\u2013-]\s*/i

export function stripImportedEventTitle(raw: string): string {
  let title = raw.trim()
  for (let i = 0; i < 3; i += 1) {
    const next = title.replace(TITLE_LABEL_PREFIX, '').trim()
    if (next === title) break
    title = next
  }
  return title
}

export function formatNumericPriceText(price: number | string | undefined): string | null {
  if (price == null || price === '') return null
  const num = typeof price === 'number' ? price : Number.parseFloat(String(price))
  if (!Number.isFinite(num)) return null
  return num.toFixed(2)
}

export function formatAutoPriceLabel(isFree: boolean, priceText: string | null): string | null {
  if (isFree) return null
  if (!priceText) return null
  if (/^\d+(\.\d+)?$/.test(priceText)) {
    return `$${Number.parseFloat(priceText).toFixed(2)}`
  }
  return priceText
}

const FREE_TEXT_PATTERNS = [
  /\bfree\s+(?:admission|entry|entrance|event|show|concert|of\s+charge|to\s+(?:attend|the\s+public|all)|and\s+open\s+to\s+(?:the\s+public|all))\b/i,
  /\badmission\s*(?:is\s*)?:?\s*free\b/i,
  /\b(?:cost|price|tickets?)\s*:\s*free\b/i,
  /\bno\s+(?:cover(?:\s+charge)?|admission\s+(?:fee|charge))\b/i,
  /^\s*free\b(?!\s*(?:parking|wi-?fi|shipping))/i,
  /\(\s*free\s*\)/i,
  /[-\u2013\u2014|:]\s*free\s*!?\s*$/i,
]

/** True only when the wording clearly says the event costs nothing (not "free parking" or "gluten-free"). */
export function textClearlySaysFree(...texts: Array<string | null | undefined>): boolean {
  return texts.some((text) => {
    const value = text?.trim()
    if (!value) return false
    return FREE_TEXT_PATTERNS.some((pattern) => pattern.test(value))
  })
}

export function guessEventType(title: string, performers: string[]): AutoEventType {
  const hay = `${title} ${performers.join(' ')}`.toLowerCase()
  if (/\btrivia\b|\bquiz\b/.test(hay)) return 'trivia'
  if (/\bcomedy\b|\bstand[- ]?up\b|\bimprov\b/.test(hay)) return 'comedy'
  if (/\bfestival\b|\bfest\b/.test(hay)) return 'festival'
  if (/\bfarmers?\s+market\b|\bmarket\b|\bflea\b|\bpop[- ]?up shop\b/.test(hay)) return 'market'
  if (/\bconcert\b|\blive music\b|\bband\b|\bopen mic\b|\bjazz\b|\bbluegrass\b|\bsymphony\b/.test(hay)) {
    return 'live_music'
  }
  if (/\bworkshop\b|\bclass\b|\blesson\b/.test(hay)) return 'workshop'
  if (/\byoga\b|\brun club\b|\bfitness\b|\b5k\b|\b10k\b|\bbootcamp\b/.test(hay)) return 'fitness'
  if (/\bhike\b|\boutdoor|\bpaddle\b|\bkayak\b|\bnature walk\b/.test(hay)) return 'outdoors'
  if (/\bstory\s*time\b|\bstorytime\b|\bfamily\b|\bkids\b|\bchildren\b/.test(hay)) return 'family'
  if (/\bwine\b|\bbeer\b|\btasting\b|\bbrunch\b|\bdinner\b|\bcocktail\b/.test(hay)) return 'food_drink'
  if (/\bnightlife\b|\bdj\b|\bdance party\b|\bkaraoke\b|\bdrag\b/.test(hay)) return 'nightlife'
  if (/\bgallery\b|\bexhibit|\bart show\b|\bart walk\b|\bmuseum\b/.test(hay)) return 'art'
  if (/\bcommunity\b|\bmeetup\b|\bvolunteer\b|\bcleanup\b|\btown hall\b/.test(hay)) return 'community'
  return 'other'
}

export function normalizeCityName(value: string | null | undefined): string {
  return (value ?? '')
    .toLowerCase()
    .replace(/[^\w\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

const STREET_WORDS: Record<string, string> = {
  street: 'st',
  avenue: 'ave',
  av: 'ave',
  road: 'rd',
  boulevard: 'blvd',
  drive: 'dr',
  lane: 'ln',
  place: 'pl',
  court: 'ct',
  highway: 'hwy',
  parkway: 'pkwy',
  square: 'sq',
  terrace: 'ter',
  north: 'n',
  south: 's',
  east: 'e',
  west: 'w',
}

export function normalizeStreet(value: string | null | undefined): string {
  return (value ?? '')
    .toLowerCase()
    .replace(/[^\w\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => STREET_WORDS[word] ?? word)
    .join(' ')
}

/** Lowercase, no punctuation, no leading "the" — for comparing place names. */
export function normalizePlaceName(value: string | null | undefined): string {
  return (value ?? '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['’]/g, '')
    .replace(/[^\w\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^the\s+/, '')
}

export type TownPlace = {
  id: string
  name: string
  address: string | null
}

export type EventLocationFields = {
  name?: string
  street?: string
  city?: string
  region?: string
  address?: string
}

function firstAddressLine(address: string | null | undefined): string {
  return normalizeStreet((address ?? '').split(',')[0])
}

/** Match an event's location to a place in the town: exact name first, then street address. */
export function matchPlaceInTown(
  location: EventLocationFields | undefined,
  places: TownPlace[],
): TownPlace | null {
  if (!location) return null

  const nameKey = normalizePlaceName(location.name)
  if (nameKey) {
    const byName = places.find((place) => normalizePlaceName(place.name) === nameKey)
    if (byName) return byName
  }

  const streetKey = firstAddressLine(location.street ?? location.address)
  if (streetKey && /^\d/.test(streetKey)) {
    const byAddress = places.find((place) => firstAddressLine(place.address) === streetKey)
    if (byAddress) return byAddress
  }

  return null
}

export function formatVenueAddress(location: EventLocationFields | undefined): string | null {
  if (!location) return null
  if (location.address?.trim()) return location.address.trim().slice(0, 300)
  const parts = [location.street, location.city, location.region]
    .map((part) => part?.trim())
    .filter(Boolean)
  return parts.length > 0 ? parts.join(', ').slice(0, 300) : null
}

export function normalizeSiblingEventTitleKey(title: string): string {
  return stripImportedEventTitle(title).toLowerCase().replace(/\s+/g, ' ').trim()
}

export function citiesClearlyDiffer(
  eventCity: string | null | undefined,
  shopCity: string | null | undefined,
): boolean {
  const eventNorm = normalizeCityName(eventCity)
  const shopNorm = normalizeCityName(shopCity)
  if (!eventNorm || !shopNorm) return false
  if (eventNorm === shopNorm) return false
  if (eventNorm.includes(shopNorm) || shopNorm.includes(eventNorm)) return false
  return true
}

const AUTO_EVENT_SKIP_TITLE =
  /\b(?:we(?:'re|’re| are)\s+|store\s+|restaurant\s+|bar\s+)closed\b|\bclosed\s+(?:for|today|on)\b|\bholiday hours\b|\bprivate (?:event|party)\b/i

export function shouldSkipAutoEventTitle(title: string): boolean {
  return AUTO_EVENT_SKIP_TITLE.test(title.trim())
}

const GENERIC_PERFORMER =
  /^(organization|organizer|venue|staff|various|various artists|guest|guests|tba|tbd|n\/a|na|none)$/i

const TITLE_NAME_BANNED =
  /\b(?:organization|organizer|venue|tba|tbd|n\/a|na|none|locals|friends|puppet|puppets|presented|edition|department|night|nights|weekend|weekends|morning|afternoon|evening|theater|theatre|company|foundation|collective|society|club|orchestra|choir|ensemble|band|trio|quartet|duo|crew|project|experience|supper|drinks|village|market|studio|gallery|museum|library|center|centre|school|university|college|team|santa|paws|claus|elf)\b/i

const TITLE_NAME_ROLE_PREFIX =
  /^(?:(?:special\s+)?guests?|hosts?|chefs?|artists?|photographers?|instructors?|coach|comedians?|musicians?|singer-songwriter|songwriter|speaker|moderator|dj|mc|prof\.|professor|rev\.|reverend|mayor|captain)\s+/i

const TITLE_NAME_PARTICLES = new Set(['de', 'del', 'van', 'von', 'la', 'le', 'da', 'di', 'du', 'bin', 'ibn'])

const TITLE_PERSON_MARKER = /\s+(?:in\s+conversation\s+with|featuring|feat\.|ft\.|w\/|with)\s+/gi

function stripTitleFallbackPrefixes(title: string): string {
  return stripImportedEventTitle(title.trim())
    .replace(/^(?:sold\s+out\s*:\s*)/i, '')
    .trim()
}

function cutPersonSegmentAfterMarker(raw: string): string {
  const text = raw.trim()
  if (!text) return ''

  let end = text.length
  const delimiterPatterns = [
    /\s-\s/,
    /\s–\s/,
    /\s—\s/,
    /:\s*/,
    /\(/,
    /\/\//,
    /\|/,
    /\s+at\s+/i,
    /\s+on\s+/i,
    /\s+for\s+/i,
    /\s+to\s+/i,
  ]
  for (const pattern of delimiterPatterns) {
    const match = pattern.exec(text)
    if (match?.index !== undefined && match.index < end) {
      end = match.index
    }
  }

  const quoteAtWord = /(?:^|\s)["'‘“](?=\S)/g
  let quoteMatch: RegExpExecArray | null
  while ((quoteMatch = quoteAtWord.exec(text)) !== null) {
    const idx = quoteMatch.index + (quoteMatch[0].startsWith(' ') ? 1 : 0)
    if (idx < end) end = idx
  }

  return text.slice(0, end).trim()
}

function stripTitleRolePrefixes(name: string): string {
  let s = name.trim()
  while (TITLE_NAME_ROLE_PREFIX.test(s)) {
    s = s.replace(TITLE_NAME_ROLE_PREFIX, '').trim()
  }
  const tokens = s.split(/\s+/).filter(Boolean)
  if (tokens[0] === 'Dr.' && tokens.length < 3) {
    s = tokens.slice(1).join(' ')
  }
  return s.trim()
}

/** Uppercase first letter; at most one additional uppercase (JoAnn, McGrory, MacKenzie). */
function isMixedCasePersonToken(token: string): boolean {
  if (!/^[A-Z]/.test(token)) return false
  const caps = (token.match(/[A-Z]/g) ?? []).length
  if (caps > 2) return false
  if (caps === 1) return /^[A-Z][a-z]+$/.test(token)
  return /^[A-Z][a-z]*[A-Z][a-z]*$/.test(token)
}

function isValidTitleNameToken(token: string, index: number, total: number): boolean {
  if (token === 'Dr.') return index === 0
  if (/^[A-Z]\.$/.test(token)) return true
  if (TITLE_NAME_PARTICLES.has(token.toLowerCase())) {
    return index > 0 && index < total - 1
  }
  if (/^[A-Z]{3,}$/.test(token)) return false
  if (isMixedCasePersonToken(token)) return true
  if (/^[A-Z]['’][A-Za-z][a-z]+$/.test(token)) return true
  if (/^[A-Z][a-z]+(?:['’][A-Za-z][a-z]+)+$/.test(token)) return true
  if (/^[A-Z][a-z]+(?:-[A-Z][a-z]+)+$/.test(token)) return true
  return false
}

export function validateConservativePersonName(raw: string): string | null {
  const name = stripTitleRolePrefixes(raw.trim())
  if (!name || TITLE_NAME_BANNED.test(name)) return null

  const tokens = name.split(/\s+/).filter(Boolean)
  if (tokens.length < 2 || tokens.length > 4) return null

  for (let i = 0; i < tokens.length; i += 1) {
    if (!isValidTitleNameToken(tokens[i]!, i, tokens.length)) return null
  }
  return name
}

function splitConservativePersonNames(segment: string): string[] {
  const chunks: string[] = []
  for (const block of segment.trim().split(/,\s*and\s+|,\s*|\s+and\s+|\s+&\s+/i)) {
    const trimmed = block.trim()
    if (trimmed) chunks.push(trimmed)
  }
  return chunks
}

function pushValidatedNames(out: string[], candidates: string[]): void {
  for (const candidate of candidates) {
    if (out.length >= 3) return
    const valid = validateConservativePersonName(candidate)
    if (!valid) continue
    if (!out.includes(valid)) out.push(valid)
  }
}

function namesFromMarkerTail(tail: string): string[] {
  const out: string[] = []
  pushValidatedNames(out, splitConservativePersonNames(cutPersonSegmentAfterMarker(tail)))
  return out
}

/**
 * Parse performer names from the title only when the wording is explicit
 * ("Live music with Jane Doe", "Jane Doe in conversation with John Roe").
 * Used as a last resort when structured source data has no names.
 */
export function conservativePeopleFromTitle(title: string): string[] {
  const work = stripTitleFallbackPrefixes(title)
  if (!work || /\b(?:santa|paws|claus|elf)\b/i.test(work)) return []

  const colonIdx = work.indexOf(':')
  const region = colonIdx === -1 ? work : work.slice(colonIdx + 1).trim()
  const out: string[] = []

  let scanText = region
  const conversation = region.match(/^(.+?)\s+in\s+conversation\s+with\s+(.+)$/i)
  if (conversation?.[1]) {
    pushValidatedNames(out, [cutPersonSegmentAfterMarker(conversation[1])])
    scanText = ` with ${conversation[2] ?? ''}`
  }

  TITLE_PERSON_MARKER.lastIndex = 0
  const matches = [...scanText.matchAll(TITLE_PERSON_MARKER)]
  for (let i = 0; i < matches.length; i += 1) {
    const current = matches[i]!
    const start = current.index! + current[0].length
    const end = i + 1 < matches.length ? matches[i + 1]!.index! : scanText.length
    pushValidatedNames(out, namesFromMarkerTail(scanText.slice(start, end)))
  }

  return out.slice(0, 3)
}

export function sanitizeAutoEventPerformers(
  performers: string[],
  placeName: string | null | undefined,
): string[] {
  const placeNorm = (placeName ?? '').trim().toLowerCase()
  const out: string[] = []
  for (const raw of performers) {
    const name = raw.trim()
    if (!name) continue
    if (!/[a-zA-Z]/.test(name)) continue
    if (GENERIC_PERFORMER.test(name)) continue
    if (placeNorm && name.toLowerCase() === placeNorm) continue
    if (out.includes(name)) continue
    out.push(name)
    if (out.length >= 10) break
  }
  return out
}

export function timezoneFromShopState(state: string | null | undefined): string {
  const code = state?.trim().toUpperCase()
  if (!code) return 'America/New_York'
  if (code === 'AK') return 'America/Anchorage'
  if (code === 'HI') return 'Pacific/Honolulu'
  if (code === 'AZ') return 'America/Phoenix'
  if (['CA', 'WA', 'OR', 'NV'].includes(code)) return 'America/Los_Angeles'
  if (['CO', 'NM', 'UT', 'MT', 'ID', 'WY'].includes(code)) return 'America/Denver'
  if (
    ['IL', 'TX', 'TN', 'LA', 'MN', 'WI', 'MO', 'AL', 'MS', 'IA', 'OK', 'KS', 'NE', 'AR'].includes(
      code,
    )
  ) {
    return 'America/Chicago'
  }
  return 'America/New_York'
}
