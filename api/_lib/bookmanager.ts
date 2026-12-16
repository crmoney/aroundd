import { randomUUID } from 'node:crypto'
import { fromZonedTime } from 'date-fns-tz'
import { parse as parseHtml } from 'node-html-parser'
import type { ParsedEventFact } from './eventReader.js'
import { stripImportedEventTitle, validateConservativePersonName } from './eventNormalize.js'
import { fetchWithHostPolicies } from './hostFetch.js'

const USER_AGENT = 'Mozilla/5.0 (compatible; AttycBot/1.0; +https://attyc.co)'

export const BOOKMANAGER_API_ORIGIN = 'https://api.bookmanager.com'

export type BookmanagerStoreConfig = {
  storeId: string
  san: string
  publicOrigin: string
}

type BookmanagerPersonRow = {
  name?: string
  first_name?: string
  last_name?: string
}

type BookmanagerListRow = {
  id: number | string
  title?: string
  description?: string
  summary?: string
  date?: string
  start_time?: string
  end_time?: string
  end_date?: string
  location_text?: string
  books?: Array<{ title?: string; author?: string; authors?: BookmanagerPersonRow[] }>
  authors?: BookmanagerPersonRow[]
  presenters?: BookmanagerPersonRow[]
  guests?: BookmanagerPersonRow[]
  participants?: BookmanagerPersonRow[]
  tickets?: Array<{ price?: number | string; amount?: number | string }>
  cancelled?: boolean
  status?: string
}

function readString(value: unknown): string | undefined {
  if (typeof value === 'string' && value.trim()) return value.trim()
  return undefined
}

export function isBookmanagerSiteHtml(html: string): boolean {
  return html.includes('bookmanager.com') && /var san="[^"]+"/.test(html) && /shop\.css\?id=\d+/.test(html)
}

export function parseBookmanagerStoreConfig(html: string, pageUrl: string): BookmanagerStoreConfig | null {
  const san = html.match(/var san="([^"]+)"/)?.[1]?.trim()
  const storeId = html.match(/shop\.css\?id=(\d+)/)?.[1]?.trim()
  if (!san || !storeId) return null

  let publicOrigin: string
  try {
    publicOrigin = new URL(pageUrl).origin
  } catch {
    return null
  }

  return { storeId, san, publicOrigin }
}

function buildEventPageUrl(publicOrigin: string, eventId: string | number): string {
  return `${publicOrigin.replace(/\/+$/, '')}/events/${eventId}`
}

function parseYmdDate(value: string): { y: string; m: string; d: string } | null {
  const match = value.match(/^(\d{4})(\d{2})(\d{2})$/)
  if (!match) return null
  return { y: match[1], m: match[2], d: match[3] }
}

function parseTimeToHm(value: string | undefined): string | null {
  if (!value?.trim()) return null
  const parts = value.trim().split(':')
  if (parts.length < 2) return null
  const hour = parts[0]?.padStart(2, '0')
  const minute = parts[1]?.padStart(2, '0')
  if (!hour || !minute) return null
  return `${hour}:${minute}`
}

function zonedDateTimeToUtcIso(dateYmd: string, timeHm: string, timeZone: string): string {
  const parsed = parseYmdDate(dateYmd)
  if (!parsed) throw new Error('fetch_failed')
  return fromZonedTime(`${parsed.y}-${parsed.m}-${parsed.d}T${timeHm}:00`, timeZone).toISOString()
}

function parseLocationText(raw: string | undefined): ParsedEventFact['location'] {
  const text = raw?.trim()
  if (!text) return undefined
  const dashParts = text.split(/\s*-\s*/)
  if (dashParts.length >= 2) {
    return { name: dashParts[0]?.trim(), street: dashParts.slice(1).join(' - ').trim() }
  }
  return { name: text }
}

function readBookmanagerPerson(row: BookmanagerPersonRow): string | null {
  const name = readString(row.name)
  if (name) return name
  const combined = [readString(row.first_name), readString(row.last_name)].filter(Boolean).join(' ')
  return combined || null
}

const BM_DESCRIPTION_MAX_NAMES = 4

const BM_BIO_LEAD_IN =
  /^(?:is|was|has|writes|lives|grew up|'s|'s|, a|, an|, the)\b/i

function stripAboutPrefix(raw: string): string {
  return raw.replace(/^(?:about|ABOUT)\s+/i, '').trim()
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function textImmediatelyAfterStrong(strongHtml: string, parentHtml: string): string {
  const idx = parentHtml.indexOf(strongHtml)
  if (idx === -1) return ''
  const afterHtml = parentHtml.slice(idx + strongHtml.length)
  return parseHtml(`<div>${afterHtml}</div>`).text.trim()
}

function hasBookmanagerBioLeadIn(afterText: string, candidateName: string): boolean {
  const after = afterText.trim()
  if (!after) return false
  if (BM_BIO_LEAD_IN.test(after)) return true
  const name = candidateName.trim()
  if (!name) return false
  const pattern = new RegExp(
    `^${escapeRegExp(name)}\\s+(?:is|was|has|writes|lives|grew up)`,
    'i',
  )
  return pattern.test(after)
}

/** Author/guest names from event description HTML (Bookmanager stores bios in <strong> tags). */
export function performersFromBookmanagerDescription(html: string | undefined): string[] {
  if (!html?.trim()) return []
  const root = parseHtml(html)
  const names: string[] = []

  for (const el of root.querySelectorAll('strong')) {
    const rawStrong = (el.text ?? '').replace(/\*+/g, '').trim()
    if (!rawStrong || rawStrong.length > 80) continue

    const parent = el.parentNode
    const parentHtml = parent?.toString() ?? el.toString()
    const afterText = textImmediatelyAfterStrong(el.toString(), parentHtml)
    if (!hasBookmanagerBioLeadIn(afterText, stripAboutPrefix(rawStrong))) continue

    const candidate = stripAboutPrefix(rawStrong)
    const valid = validateConservativePersonName(candidate)
    if (!valid || names.includes(valid)) continue
    names.push(valid)
    if (names.length >= BM_DESCRIPTION_MAX_NAMES) break
  }

  return names
}

/** Performers from Bookmanager API fields — never from the event title. */
export function performersFromBookmanagerRow(row: BookmanagerListRow): string[] {
  const names: string[] = []

  const push = (value: string | null | undefined) => {
    const trimmed = value?.trim()
    if (trimmed && !names.includes(trimmed)) names.push(trimmed)
  }

  for (const person of [
    ...(row.authors ?? []),
    ...(row.presenters ?? []),
    ...(row.guests ?? []),
    ...(row.participants ?? []),
  ]) {
    push(readBookmanagerPerson(person))
  }

  for (const book of row.books ?? []) {
    push(readString(book.author))
    for (const author of book.authors ?? []) {
      push(readBookmanagerPerson(author))
    }
  }

  for (const fromDescription of performersFromBookmanagerDescription(row.description)) {
    push(fromDescription)
  }

  return names.slice(0, 10)
}

function priceFromTickets(tickets: BookmanagerListRow['tickets']): { isFree: boolean; priceText: string | null } {
  if (!tickets?.length) return { isFree: true, priceText: null }
  for (const ticket of tickets) {
    const raw = ticket.price ?? ticket.amount
    if (raw == null || raw === '') continue
    const num = typeof raw === 'number' ? raw : Number.parseFloat(String(raw))
    if (Number.isFinite(num) && num === 0) continue
    if (Number.isFinite(num)) return { isFree: false, priceText: num.toFixed(2) }
    return { isFree: false, priceText: String(raw) }
  }
  return { isFree: true, priceText: null }
}

function isCancelledRow(row: BookmanagerListRow): boolean {
  if (row.cancelled === true) return true
  const status = readString(row.status)?.toLowerCase()
  return status === 'cancelled' || status === 'canceled'
}

export function mapBookmanagerRowToFact(
  row: BookmanagerListRow,
  publicOrigin: string,
  timeZone: string,
): ParsedEventFact | null {
  const title = readString(row.title)
  const date = readString(row.date)
  const startHm = parseTimeToHm(readString(row.start_time))
  if (!title || !date || !startHm) return null

  const eventId = String(row.id)
  const eventUrl = buildEventPageUrl(publicOrigin, eventId)

  let endDate: string | undefined
  const endHm = parseTimeToHm(readString(row.end_time))
  const endDateRaw = readString(row.end_date) || date
  if (endHm) {
    try {
      endDate = zonedDateTimeToUtcIso(endDateRaw, endHm, timeZone)
    } catch {
      endDate = undefined
    }
  }

  const { isFree, priceText } = priceFromTickets(row.tickets)
  const performers = performersFromBookmanagerRow(row)

  let startDate: string
  try {
    startDate = zonedDateTimeToUtcIso(date, startHm, timeZone)
  } catch {
    return null
  }

  return {
    title: stripImportedEventTitle(title),
    startDate,
    endDate,
    cancelled: isCancelledRow(row),
    location: parseLocationText(readString(row.location_text)),
    isFree,
    priceText,
    performers,
    eventUrl,
  }
}

async function postBookmanagerCustomerApi(
  route: string,
  san: string,
  fields: Record<string, string>,
  timeoutMs: number,
): Promise<unknown> {
  const url = new URL(`/customer/${route}`, BOOKMANAGER_API_ORIGIN)
  url.searchParams.set('_cb', san)

  const form = new FormData()
  const sessionId = randomUUID()
  form.append('uuid', sessionId)
  form.append('session_id', sessionId)
  form.append('log_url', '/events')
  for (const [key, value] of Object.entries(fields)) {
    form.append(key, value)
  }

  const response = await fetchWithHostPolicies(
    url,
    {
      method: 'POST',
      body: form,
      headers: { 'User-Agent': USER_AGENT },
    },
    timeoutMs,
  )

  if (!response.ok) {
    if (response.status === 429 || response.status === 503) throw new Error('rate_limited')
    throw new Error('fetch_failed')
  }

  const json = (await response.json()) as { error?: string; rows?: BookmanagerListRow[] }
  if (json.error) throw new Error('fetch_failed')
  return json
}

function todayYmdInTimeZone(timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date())
  const year = parts.find((p) => p.type === 'year')?.value
  const month = parts.find((p) => p.type === 'month')?.value
  const day = parts.find((p) => p.type === 'day')?.value
  if (!year || !month || !day) return ''
  return `${year}${month}${day}`
}

export async function fetchBookmanagerEventList(
  config: BookmanagerStoreConfig,
  timeZone: string,
  options: { limit?: number; offset?: number; timeoutMs?: number } = {},
): Promise<BookmanagerListRow[]> {
  const limit = options.limit ?? 20
  const offset = options.offset ?? 0
  const startDate = todayYmdInTimeZone(timeZone)

  const json = (await postBookmanagerCustomerApi(
    'event/v2/list',
    config.san,
    {
      store_id: config.storeId,
      start_date: startDate,
      offset: String(offset),
      limit: String(limit),
    },
    options.timeoutMs ?? 8_000,
  )) as { rows?: BookmanagerListRow[] }

  return json.rows ?? []
}

export async function fetchBookmanagerEventDetail(
  config: BookmanagerStoreConfig,
  eventId: string,
  timeoutMs: number = 8_000,
): Promise<BookmanagerListRow | null> {
  const json = (await postBookmanagerCustomerApi(
    'event/v2/get',
    config.san,
    {
      store_id: config.storeId,
      event_id: eventId,
    },
    timeoutMs,
  )) as BookmanagerListRow

  if (!json?.id) return null
  return json
}

export async function readBookmanagerEvents(
  html: string,
  pageUrl: string,
  timeZone: string,
  knownExternalIds: Set<string>,
  options: {
    canFetch: () => boolean
    markFetch: () => void
    fetchDetailForNew?: boolean
    maxNewDetails?: number
    /** Nightly sync: do not refetch known events for performer names. */
    listOnly?: boolean
    onDetailFetchFailed?: () => void
  },
): Promise<ParsedEventFact[]> {
  const config = parseBookmanagerStoreConfig(html, pageUrl)
  if (!config) return []

  if (!options.canFetch()) return []

  options.markFetch()
  const rows = await fetchBookmanagerEventList(config, timeZone, { limit: 20, offset: 0 })

  const facts: ParsedEventFact[] = []
  let newDetailFetches = 0
  const maxNewDetails = options.maxNewDetails ?? 10

  for (const row of rows) {
    const mappedFromList = mapBookmanagerRowToFact(row, config.publicOrigin, timeZone)
    if (!mappedFromList?.eventUrl) continue

    const externalKey = mappedFromList.eventUrl.trim().slice(0, 300)
    const isKnown = knownExternalIds.has(externalKey)
    const listPerformersEmpty = mappedFromList.performers.length === 0
    // List API rows include title, times, price, location — detail is for extra performer text only.
    const shouldFetchDetail =
      options.fetchDetailForNew !== false &&
      newDetailFetches < maxNewDetails &&
      (options.listOnly ? false : !isKnown || listPerformersEmpty)

    if (shouldFetchDetail) {
      if (!options.canFetch()) {
        facts.push(mappedFromList)
        continue
      }
      options.markFetch()
      newDetailFetches += 1
      try {
        const detail = await fetchBookmanagerEventDetail(config, String(row.id))
        const mappedDetail = detail
          ? mapBookmanagerRowToFact(detail, config.publicOrigin, timeZone)
          : null
        facts.push(mappedDetail ?? mappedFromList)
      } catch {
        options.onDetailFetchFailed?.()
        facts.push(mappedFromList)
      }
      continue
    }

    facts.push(mappedFromList)
  }

  return facts
}
