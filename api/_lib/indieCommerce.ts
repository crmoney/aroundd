import { parse } from 'date-fns'
import { fromZonedTime } from 'date-fns-tz'
import { parse as parseHtml } from 'node-html-parser'
import type { ParsedEventFact } from './eventReader.js'
import { stripImportedEventTitle } from './eventNormalize.js'

export function isIndieCommerceEventList(html: string): boolean {
  return (
    html.includes('view-indiecommerce-event-list') ||
    html.includes('indiecommerce_event_list') ||
    html.includes('event-list__details--label')
  )
}

export function extractIndieCommerceNextListUrl(html: string, baseUrl: string): string | null {
  const root = parseHtml(html)
  const link = root.querySelector('.event-list__header--next-link a[href]')
  const href = link?.getAttribute('href')?.trim()
  if (!href) return null
  try {
    return new URL(href, baseUrl).toString()
  } catch {
    return null
  }
}

export function extractIndieCommerceDetailUrls(html: string, baseUrl: string): string[] {
  const root = parseHtml(html)
  const base = new URL(baseUrl)
  const urls = new Set<string>()

  for (const anchor of root.querySelectorAll('a.event-list__links--event[href], h3.event-list__title a[href]')) {
    const href = anchor.getAttribute('href')?.trim()
    if (!href || !href.startsWith('/event/')) continue
    try {
      const absolute = new URL(href, base).toString()
      if (new URL(absolute).origin !== base.origin) continue
      if (!isUpcomingEventPath(absolute)) continue
      urls.add(absolute.split('?')[0] ?? absolute)
    } catch {
      // skip
    }
  }

  return [...urls]
}

function isUpcomingEventPath(url: string): boolean {
  const match = url.match(/\/event\/(\d{4})-(\d{2})-(\d{2})\//)
  if (!match) return true
  const [, y, m, d] = match
  const endOfDay = fromZonedTime(`${y}-${m}-${d}T23:59:59`, 'UTC')
  return endOfDay.getTime() >= Date.now() - 3 * 60 * 60 * 1000
}

function parseIndieDateText(raw: string): string | null {
  const text = raw.trim()
  const formats = ['EEE, M/d/yyyy', 'EEE, MM/dd/yyyy', 'M/d/yyyy', 'MM/dd/yyyy']
  for (const fmt of formats) {
    try {
      const parsed = parse(text, fmt, new Date())
      if (!Number.isNaN(parsed.getTime())) {
        const y = parsed.getFullYear()
        const mo = String(parsed.getMonth() + 1).padStart(2, '0')
        const day = String(parsed.getDate()).padStart(2, '0')
        return `${y}-${mo}-${day}`
      }
    } catch {
      // try next
    }
  }
  return null
}

function parseTimeToken(token: string): string | null {
  let text = token.trim().toLowerCase()
  if (!text) return null
  if (text === 'noon') return '12:00'
  if (text === 'midnight') return '00:00'

  const match = text.match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)$/)
  if (!match) return null

  let hour = Number.parseInt(match[1], 10)
  const minute = match[2] ? Number.parseInt(match[2], 10) : 0
  const meridiem = match[3]
  if (meridiem === 'pm' && hour < 12) hour += 12
  if (meridiem === 'am' && hour === 12) hour = 0
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
}

function parseIndieTimeRange(raw: string): { start: string; end?: string } | null {
  const text = raw.trim().replace(/\s+/g, ' ')
  if (!text) return null

  const parts = text.split(/\s*-\s*/)
  if (parts.length === 1) {
    const start = parseTimeToken(parts[0] ?? '')
    return start ? { start } : null
  }

  const start = parseTimeToken(parts[0] ?? '')
  const end = parseTimeToken(parts[1] ?? '')
  if (!start) return null
  return end ? { start, end } : { start }
}

function zonedDateTimeToUtcIso(date: string, time: string, timeZone: string): string {
  return fromZonedTime(`${date}T${time}:00`, timeZone).toISOString()
}

function readLabelValue(article: ReturnType<typeof parseHtml>, label: string): string {
  for (const item of article.querySelectorAll('.event-list__details--item')) {
    const labelEl = item.querySelector('.event-list__details--label')
    if (!labelEl?.text.trim().toLowerCase().startsWith(label.toLowerCase())) continue
    return item.text.replace(labelEl.text, '').trim()
  }
  return ''
}

function parsePlaceCity(placeHtml: string): { name?: string; city?: string; region?: string; street?: string } {
  const root = parseHtml(placeHtml)
  const address = root.querySelector('address')
  if (!address) return {}

  const lines = address.innerHTML
    .split(/<br\s*\/?>/i)
    .map((line) => line.replace(/<[^>]+>/g, '').trim())
    .filter(Boolean)

  const name = lines[0]
  const street = lines[1]
  const cityLine = lines[2] ?? ''
  const cityMatch = cityLine.match(/^(.+?),\s*([A-Z]{2})\b/)
  return {
    name,
    street,
    city: cityMatch?.[1]?.trim(),
    region: cityMatch?.[2]?.trim(),
  }
}

export function parseIndieCommerceListEvents(
  html: string,
  baseUrl: string,
  timeZone: string,
): ParsedEventFact[] {
  const root = parseHtml(html)
  const facts: ParsedEventFact[] = []

  for (const article of root.querySelectorAll('article.event-list, article[id^="event-"]')) {
    const titleLink = article.querySelector('h3.event-list__title a[href]')
    const detailLink = article.querySelector('a.event-list__links--event[href]')
    const href = detailLink?.getAttribute('href') ?? titleLink?.getAttribute('href')
    if (!href?.startsWith('/event/')) continue

    let eventUrl: string
    try {
      eventUrl = new URL(href, baseUrl).toString().split('?')[0] ?? href
    } catch {
      continue
    }

    if (!isUpcomingEventPath(eventUrl)) continue

    const titleRaw = titleLink?.text.trim() ?? article.querySelector('h3')?.text.trim()
    if (!titleRaw) continue

    const dateText = readLabelValue(article, 'Date:')
    const timeText = readLabelValue(article, 'Time:')
    const date = parseIndieDateText(dateText)
    const times = timeText ? parseIndieTimeRange(timeText) : null
    if (!date || !times) continue

    let location: ParsedEventFact['location']
    const placeBlock = article.querySelector('.event-details__location--location')
    if (placeBlock) {
      location = parsePlaceCity(placeBlock.innerHTML)
    }

    facts.push({
      title: stripImportedEventTitle(titleRaw),
      startDate: zonedDateTimeToUtcIso(date, times.start, timeZone),
      endDate: times.end ? zonedDateTimeToUtcIso(date, times.end, timeZone) : undefined,
      cancelled: false,
      location,
      isFree: true,
      priceText: null,
      performers: [],
      eventUrl,
    })
  }

  return facts
}

export function dedupeParsedEvents(events: ParsedEventFact[]): ParsedEventFact[] {
  const map = new Map<string, ParsedEventFact>()
  for (const event of events) {
    const key = event.eventUrl ?? `${event.title}|${event.startDate}`
    if (!map.has(key)) map.set(key, event)
  }
  return [...map.values()]
}

const INDIE_AUTHOR_ROLE_SUFFIX =
  /\s*\((?:foreword|introduction|illustrator|adapted|afterword|edited|translated|contribution)[^)]*\)\s*$/i

const INDIE_AUTHOR_ROLE_IN_TEXT =
  /\((?:foreword|introduction|illustrator|adapted|afterword|edited|translated|contribution)/i

export function isIndieCommerceEventDetailHtml(html: string): boolean {
  return (
    html.includes('product-list__author') ||
    html.includes('view-indiecommerce-event') ||
    html.includes('event-details__')
  )
}

/** Author/performer names from IndieCommerce event detail HTML (JSON-LD often lacks performer). */
export function parseIndieCommerceDetailPerformers(html: string): string[] {
  if (!isIndieCommerceEventDetailHtml(html)) return []
  const root = parseHtml(html)
  const names: string[] = []

  const pushName = (raw: string) => {
    let text = raw.trim()
    if (!text) return
    text = text.replace(INDIE_AUTHOR_ROLE_SUFFIX, '').trim()
    if (text && !names.includes(text)) names.push(text)
  }

  const featuredBlock = root.querySelector('.product-list__author')
  if (featuredBlock) {
    for (const anchor of featuredBlock.querySelectorAll('a[href*="type=author"]')) {
      const raw = anchor.text?.trim() ?? ''
      if (!raw || INDIE_AUTHOR_ROLE_IN_TEXT.test(raw)) continue
      pushName(raw)
    }
  }

  for (const item of root.querySelectorAll('.event-list__details--item')) {
    const label = item.querySelector('.event-list__details--label')?.text?.trim() ?? ''
    if (!/^(authors?|featuring|guests?|presenters?)\b/i.test(label)) continue
    const value = item.text?.replace(label, '').trim() ?? ''
    if (value) pushName(value)
  }

  return names.slice(0, 10)
}
