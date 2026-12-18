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

export function guessEventType(title: string, performers: string[]): AutoEventType {
  const hay = `${title} ${performers.join(' ')}`.toLowerCase()
  if (/\btrivia\b/.test(hay)) return 'trivia'
  if (/\bcomedy\b|\bstand[- ]?up\b/.test(hay)) return 'comedy'
  if (/\bfestival\b/.test(hay)) return 'festival'
  if (/\bfarmers?\s+market\b|\bmarket\b/.test(hay)) return 'market'
  if (/\bconcert\b|\blive music\b|\bband\b/.test(hay)) return 'live_music'
  if (/\bworkshop\b|\bclass\b/.test(hay)) return 'workshop'
  if (/\byoga\b|\brun club\b|\bfitness\b|\b5k\b/.test(hay)) return 'fitness'
  if (/\bhike\b|\boutdoor/.test(hay)) return 'outdoors'
  if (/\bstory\s*time\b|\bstorytime\b|\bfamily\b|\bkids\b/.test(hay)) return 'family'
  if (/\bwine\b|\bbeer\b|\btasting\b|\bbrunch\b|\bdinner\b/.test(hay)) return 'food_drink'
  if (/\bnightlife\b|\bdj\b|\bdance party\b/.test(hay)) return 'nightlife'
  if (/\bgallery\b|\bexhibit|\bart show\b/.test(hay)) return 'art'
  if (/\bbook club\b|\bcommunity\b|\bmeetup\b|\bvolunteer\b/.test(hay)) return 'community'
  return 'other'
}

export function normalizeCityName(value: string | null | undefined): string {
  return (value ?? '')
    .toLowerCase()
    .replace(/[^\w\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function normalizeStreet(value: string | null | undefined): string {
  return (value ?? '')
    .toLowerCase()
    .replace(/[^\w\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export type ShopLocationFields = {
  id: string
  name: string
  city: string | null
  state: string | null
  address?: string | null
}

export function normalizeSiblingEventTitleKey(title: string): string {
  return stripImportedEventTitle(title).toLowerCase().replace(/\s+/g, ' ').trim()
}

function scoreShopNameAgainstEventText(
  shop: ShopLocationFields,
  locationName: string,
  titleNorm: string,
): number {
  let score = 0
  const shopName = shop.name.toLowerCase()
  const loc = locationName.toLowerCase()

  if (loc && (loc.includes(shopName) || shopName.includes(loc))) score += 14

  const tokens = shopName.split(/\s+/).filter((token) => token.length >= 5)
  for (const token of tokens) {
    if (loc.includes(token)) score += 6
    if (titleNorm.includes(token)) score += 3
  }

  return score
}

export function pickShopForEventLocation(
  fact: {
    title?: string
    location?: { name?: string; city?: string; street?: string }
  },
  sourceShop: ShopLocationFields,
  siblingShops: ShopLocationFields[],
): ShopLocationFields {
  const candidates = [
    sourceShop,
    ...siblingShops.filter((shop) => shop.id !== sourceShop.id),
  ]

  const eventCity = normalizeCityName(fact.location?.city)
  const eventStreet = normalizeStreet(fact.location?.street)
  const eventLocationName = (fact.location?.name ?? '').trim()
  const titleNorm = (fact.title ?? '').toLowerCase()

  let best: ShopLocationFields = sourceShop
  let bestScore = 0

  for (const shop of candidates) {
    let score = 0
    const shopCity = normalizeCityName(shop.city)
    if (eventCity && shopCity) {
      if (eventCity === shopCity) score += 10
      else if (eventCity.includes(shopCity) || shopCity.includes(eventCity)) score += 7
    }

    const shopStreet = normalizeStreet(shop.address)
    if (eventStreet && shopStreet) {
      if (shopStreet.includes(eventStreet) || eventStreet.includes(shopStreet)) score += 8
    }

    score += scoreShopNameAgainstEventText(shop, eventLocationName, titleNorm)

    if (score > bestScore) {
      bestScore = score
      best = shop
    } else if (score === bestScore && score > 0 && shop.id === sourceShop.id) {
      best = sourceShop
    }
  }

  return bestScore > 0 ? best : sourceShop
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
  /\b(pre[-\s]?order|preorder)\b|\bstore closed\b|\bclosed for\b|\bholiday hours\b|\bprivate event\b/i

export function shouldSkipAutoEventTitle(title: string): boolean {
  return AUTO_EVENT_SKIP_TITLE.test(title.trim())
}

const GENERIC_PERFORMER =
  /^(organization|organizer|bookstore|record store|tba|tbd|n\/a|na|none)$/i

/** True when a people[] entry was likely parsed from the title (e.g. after "w/" or "with"). */
export function isTitleDerivedPersonName(person: string, title: string): boolean {
  const name = person.trim()
  if (!name) return false
  const nameLower = name.toLowerCase()
  const titleLower = title.toLowerCase()
  if (!titleLower.includes(nameLower)) return false

  const withTail = title.match(/\b(?:w\/|with)\s+(.+)$/i)?.[1]?.toLowerCase()
  if (withTail && withTail.includes(nameLower)) return true

  const afterColon = title.match(/:\s*(.+)$/i)?.[1]?.toLowerCase()
  if (afterColon && afterColon.includes(nameLower)) {
    if (/\b(?:w\/|with)\b/i.test(afterColon)) return true
  }

  return false
}

export function removeTitleDerivedPeople(title: string, people: string[]): string[] {
  if (people.length === 0) return people
  return people.filter((person) => !isTitleDerivedPersonName(person, title))
}

const TITLE_FALLBACK_SKIP =
  /\b(story\s*time|storytime|book\s+club|listening\s+party|record\s+swap|store\s+closed)\b/i

const TITLE_NAME_BANNED =
  /\b(?:organization|organizer|bookstore|record store|tba|tbd|n\/a|na|none|locals|puppet|puppets|presented|edition|department|night|weekend|weekends|morning|writing|theater|theatre|company|wine|cheese|foundation|collective|society|press|club|orchestra|choir|ensemble|supper|drinks|reads|fables|village|market|studio|gallery|museum|library|center|centre|school|university|college|team|santa|paws|claus|elf)\b/i

const TITLE_NAME_ROLE_PREFIX =
  /^(?:(?:special\s+)?guest|connections\s+editor|(?:managing\s+)?editor|authors?|poets?|illustrators?|editors?|chefs?|hosts?|artists?|photographers?|journalists?|moderators?|chef|host|prof\.|professor|commander|captain|rev\.|reverend|judge|senator|mayor)\s+/i

const TITLE_AUTHOR_PREFIX_EVENT_SUFFIX =
  /\s+(?:book\s+launch|book\s+discussion\s+and\s+signing)$/i

const TITLE_QUESTION_PREFIX = /^(?:what|which|how|when|where|why)\b/i

const TITLE_NAME_PARTICLES = new Set([
  'de',
  'del',
  'van',
  'von',
  'la',
  'le',
  'da',
  'di',
  'du',
  'bin',
  'ibn',
])

const TITLE_PERSON_MARKER =
  /\s+(?:in\s+conversation\s+with|featuring|feat\.|w\/|with\s+a\s+reading\s+by|with|by)\s+/gi

export type ConservativeTitlePeopleOptions = {
  eventType?: AutoEventType | string | null
}

function stripTitleFallbackPrefixes(title: string): string {
  let s = stripImportedEventTitle(title.trim())
  s = s.replace(/^(?:sold\s+out\s*:\s*)/i, '').trim()
  return s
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

  const quoteAtWord = /(?:^|\s)["''""](?=\S)/g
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
  if (/^[A-Z][''][A-Za-z][a-z]+$/.test(token)) return true
  if (/^[A-Z][a-z]+(?:[''][A-Za-z][a-z]+)+$/.test(token)) return true
  if (/^[A-Z][a-z]+(?:-[A-Z][a-z]+)+$/.test(token)) return true
  return false
}

function looksLikeBookTitlePrefix(prefix: string): boolean {
  const p = prefix.trim()
  if (!p) return true
  if (TITLE_QUESTION_PREFIX.test(p)) return true
  if (/\bat the\b/i.test(p)) return true
  if (/^the\s+/i.test(p) && /\b(?:shared|life|story|tale|gate)\b/i.test(p)) return true
  if (/\band\b/i.test(p) && p.split(/\s+/).filter(Boolean).length >= 5) return true
  if (/\b(?:lit\s+angels?)\b/i.test(p)) return true
  return false
}

function looksLikeAllCapsBookTitleBeforeGuest(region: string): boolean {
  const guestIdx = region.search(/\s+(?:w\/|with)\s+/i)
  const bookPortion = (guestIdx === -1 ? region : region.slice(0, guestIdx)).trim()
  const words = bookPortion.split(/\s+/).filter(Boolean)
  if (words.length === 0) return false
  const loud = words.filter((word) => /^[A-Z0-9][A-Z0-9'&:.-]*$/.test(word) && word === word.toUpperCase())
  return loud.length / words.length >= 0.55
}

function isBookClubTitleContext(work: string, eventType?: string | null): boolean {
  if (eventType === 'book_club') return true
  return /\b(?:book\s+group|book\s+club|reading\s+group)\b/i.test(work)
}

function titleContainsHolidayCharacterBan(work: string): boolean {
  return /\b(?:santa|paws|claus|elf)\b/i.test(work)
}

function allPersonMarkerMatches(text: string): RegExpExecArray[] {
  TITLE_PERSON_MARKER.lastIndex = 0
  const matches: RegExpExecArray[] = []
  let match: RegExpExecArray | null
  while ((match = TITLE_PERSON_MARKER.exec(text)) !== null) {
    matches.push(match)
  }
  return matches
}

function isByMarker(markerText: string): boolean {
  return /^\s+by\s+$/i.test(markerText)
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
  const normalized = segment.trim()
  if (!normalized) return []

  const chunks: string[] = []
  for (const andCommaBlock of normalized.split(/, and /i)) {
    for (const commaBlock of andCommaBlock.split(/, /)) {
      for (const andBlock of commaBlock.split(/ and /i)) {
        for (const ampBlock of andBlock.split(/ & /i)) {
          const trimmed = ampBlock.trim()
          if (trimmed) chunks.push(trimmed)
        }
      }
    }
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
  const cut = cutPersonSegmentAfterMarker(tail)
  const parts = splitConservativePersonNames(cut)
  const out: string[] = []
  pushValidatedNames(out, parts)
  return out
}

function lastPersonMarkerMatch(text: string): RegExpExecArray | null {
  TITLE_PERSON_MARKER.lastIndex = 0
  let last: RegExpExecArray | null = null
  let match: RegExpExecArray | null
  while ((match = TITLE_PERSON_MARKER.exec(text)) !== null) {
    last = match
  }
  return last
}

function hasBookTitleDashAfterMarker(text: string): boolean {
  const marker = lastPersonMarkerMatch(text)
  if (!marker) return false
  const tail = text.slice(marker.index! + marker[0].length)
  return /\s[-–—]\s/.test(tail)
}

function tryLeadingNamePair(text: string, out: string[]): void {
  const allowLeadingForWith = hasBookTitleDashAfterMarker(text)

  const conversationPatterns = [
    /^author\s+(.+?)\s+in\s+conversation\s+with\s+(.+)$/i,
    /^(.+?)\s+in\s+conversation\s+with\s+(.+)$/i,
  ]
  for (const pattern of conversationPatterns) {
    const match = text.match(pattern)
    if (!match?.[1] || !match[2]) continue
    pushValidatedNames(out, [match[1]])
    pushValidatedNames(out, namesFromMarkerTail(match[2]))
    return
  }

  const withMatch = text.match(/^(.+?)\s+with\s+(.+)$/i)
  if (!withMatch?.[1] || !withMatch[2]) return
  if (/\s+in\s+conversation\s+with\s+/i.test(text)) return
  if (allowLeadingForWith) {
    pushValidatedNames(out, [withMatch[1]])
  }
  pushValidatedNames(out, namesFromMarkerTail(withMatch[2]))
}

function tryBookDiscussionLeadingPair(text: string, out: string[]): void {
  const match = text.match(/^(.+?)\s+book\s+discussion\s+and\s+signing\s+with\s+(.+)$/i)
  if (!match?.[1] || !match[2]) return
  pushValidatedNames(out, [match[1]])
  pushValidatedNames(out, namesFromMarkerTail(match[2]))
}

function tryLeadingAuthorBeforeColon(prefixRaw: string, parseRegion: string, out: string[]): void {
  let prefix = prefixRaw.trim()
  const hadEventSuffix = TITLE_AUTHOR_PREFIX_EVENT_SUFFIX.test(prefix)
  prefix = prefix.replace(TITLE_AUTHOR_PREFIX_EVENT_SUFFIX, '').trim()
  if (!validateConservativePersonName(prefix)) return
  if (looksLikeBookTitlePrefix(prefix)) return

  const guestInRegion = /\b(?:w\/|with)\s+/i.test(parseRegion)
  const shouldExtractLeading =
    hadEventSuffix ||
    looksLikeAllCapsBookTitleBeforeGuest(parseRegion) ||
    /\s+in\s+conversation\s+with\s+/i.test(parseRegion) ||
    guestInRegion

  if (!shouldExtractLeading) return
  pushValidatedNames(out, [prefix])
}

function collectNamesFromMarkerRegion(
  region: string,
  out: string[],
  skipByMarker: boolean,
): void {
  const conversation = region.match(/^(.+?)\s+in\s+conversation\s+with\s+(.+)$/is)
  let scanText = region
  if (conversation?.[1]) {
    pushValidatedNames(out, [cutPersonSegmentAfterMarker(conversation[1])])
    pushValidatedNames(out, namesFromMarkerTail(conversation[2] ?? ''))
    scanText = conversation[2] ?? ''
  }

  const leadComma = scanText.match(/^([^,]+),\s*/)
  if (leadComma?.[1] && conversation) {
    pushValidatedNames(out, [leadComma[1]])
    scanText = scanText.slice(leadComma[0].length)
  }

  const matches = allPersonMarkerMatches(scanText)
  for (let i = 0; i < matches.length; i += 1) {
    const current = matches[i]!
    if (skipByMarker && isByMarker(current[0])) continue
    const start = current.index! + current[0].length
    const end = i + 1 < matches.length ? matches[i + 1]!.index! : scanText.length
    const segment = scanText.slice(start, end)
    pushValidatedNames(out, namesFromMarkerTail(segment))
  }
}

/**
 * Parse performer/author names from the title only when the wording is explicit (w/, with, etc.).
 * Used as a last resort when structured source data has no names.
 */
export function conservativePeopleFromTitle(
  title: string,
  options: ConservativeTitlePeopleOptions = {},
): string[] {
  const work = stripTitleFallbackPrefixes(title)
  if (!work || TITLE_FALLBACK_SKIP.test(work)) return []
  if (titleContainsHolidayCharacterBan(work)) return []

  const skipByMarker = isBookClubTitleContext(work, options.eventType)
  const out: string[] = []
  const colonIdx = work.indexOf(':')
  const parseRegion = colonIdx === -1 ? work : work.slice(colonIdx + 1).trim()

  tryBookDiscussionLeadingPair(work, out)

  if (colonIdx === -1) {
    tryLeadingNamePair(work, out)
    collectNamesFromMarkerRegion(work, out, skipByMarker)
  } else {
    tryLeadingAuthorBeforeColon(work.slice(0, colonIdx), parseRegion, out)
    collectNamesFromMarkerRegion(parseRegion, out, skipByMarker)
  }

  return out.slice(0, 3)
}

export function sanitizeAutoEventPerformers(
  performers: string[],
  shopName: string | null | undefined,
): string[] {
  const shopNorm = (shopName ?? '').trim().toLowerCase()
  const out: string[] = []
  for (const raw of performers) {
    const name = raw.trim()
    if (!name) continue
    if (!/[a-zA-Z]/.test(name)) continue
    if (GENERIC_PERFORMER.test(name)) continue
    if (shopNorm && name.toLowerCase() === shopNorm) continue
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
