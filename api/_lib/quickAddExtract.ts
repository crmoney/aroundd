import { fromZonedTime } from 'date-fns-tz'
import { parse as parseHtml } from 'node-html-parser'
import { classifyNetworkError } from './fetchErrors.js'
import { fetchUrlContent, RobotsCache, validatePublicUrl } from './eventReader.js'

export const TEXT_CAP = 20_000
const MAX_IMAGE_BYTES = 5 * 1024 * 1024
const MAX_TEXT_INPUT = 100_000

const EVENT_TYPES = [
  'live_music',
  'trivia',
  'comedy',
  'art',
  'market',
  'festival',
  'food_drink',
  'outdoors',
  'fitness',
  'community',
  'family',
  'workshop',
  'nightlife',
  'other',
] as const

const NEWS_CATEGORIES = ['development', 'road_closure', 'opening', 'closing', 'community', 'other'] as const
const GROUP_CATEGORIES = [
  'run_club',
  'book_club',
  'creative',
  'newcomers',
  'volunteer',
  'sports',
  'social',
  'other',
] as const
const JOIN_PLATFORMS = [
  'heylo',
  'instagram',
  'luma',
  'meetup',
  'facebook',
  'partiful',
  'website',
  'other',
] as const

const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const

export type QuickAddKind = 'event' | 'news' | 'happy_hour' | 'group'
export type QuickAddConfidence = 'high' | 'medium' | 'low'

export type QuickAddEvent = {
  title: string | null
  event_type: (typeof EVENT_TYPES)[number] | null
  starts_at: string | null
  ends_at: string | null
  is_free: boolean | null
  price_text: string | null
  venue_name: string | null
  venue_address: string | null
  description: string | null
  event_url: string | null
}

export type QuickAddNews = {
  title: string | null
  summary: string | null
  category: (typeof NEWS_CATEGORIES)[number] | null
  source_name: string | null
  published_on: string | null
  expires_on: string | null
}

export type QuickAddHappyHour = {
  venue_name: string | null
  venue_address: string | null
  days: number[]
  start_time: string | null
  end_time: string | null
  deal: string | null
}

export type QuickAddGroup = {
  name: string | null
  category: (typeof GROUP_CATEGORIES)[number] | null
  description: string | null
  meets_text: string | null
  join_url: string | null
  join_platform: (typeof JOIN_PLATFORMS)[number] | null
  is_newcomer_friendly: boolean | null
}

export type QuickAddDraft = {
  kind: QuickAddKind
  confidence: QuickAddConfidence
  missing: string[]
  source_url: string | null
  event: QuickAddEvent | null
  news: QuickAddNews | null
  happy_hour: QuickAddHappyHour | null
  group: QuickAddGroup | null
}

export class QuickAddError extends Error {
  readonly status: number
  readonly code: string

  constructor(status: number, code: string, message: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

type ExtractInput = {
  townName: string
  timeZone: string
  mode: 'link' | 'text' | 'image'
  url?: string
  text?: string
  image?: { mediaType?: string; data?: string }
}

function cleanLabel(value: string, max: number): string {
  return value.replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max)
}

function modelName(): string {
  const raw = process.env.ANTHROPIC_MODEL?.trim() || 'claude-haiku-5-5'
  return /^[a-zA-Z0-9._:-]{1,80}$/.test(raw) ? raw : 'claude-haiku-5-5'
}

function isSocialHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^www\./, '')
  return (
    host === 'instagram.com' ||
    host.endsWith('.instagram.com') ||
    host === 'facebook.com' ||
    host.endsWith('.facebook.com') ||
    host === 'fb.com' ||
    host.endsWith('.fb.com') ||
    host === 'fb.me' ||
    host.endsWith('.fb.me')
  )
}

function unreadableMessage(hostname: string): string {
  if (isSocialHost(hostname)) {
    return 'Instagram and Facebook links usually cannot be read. Paste the text or upload a screenshot instead.'
  }
  return 'That page could not be read. It may be blocked or timed out. Paste the text or upload a screenshot instead.'
}

export function htmlToReadableText(html: string): string {
  const root = parseHtml(html)
  for (const node of root.querySelectorAll('script, style, noscript, svg, iframe, canvas')) {
    node.remove()
  }
  const main = root.querySelector('main, article, [role="main"]')
  const source = main && main.structuredText.trim().length > 80 ? main : root
  return source.structuredText.replace(/\n{3,}/g, '\n\n').trim()
}

async function readPageText(rawUrl: string): Promise<{ text: string; finalUrl: string; truncated: boolean }> {
  let start: URL
  try {
    start = validatePublicUrl(rawUrl)
  } catch {
    throw new QuickAddError(400, 'unreadable', 'That URL is not allowed. Paste the text or upload a screenshot instead.')
  }

  const robots = new RobotsCache()
  try {
    await robots.assertAllowed(start)
  } catch {
    throw new QuickAddError(400, 'unreadable', unreadableMessage(start.hostname))
  }

  let fetched: { body: string; contentType: string; finalUrl: string }
  try {
    fetched = await fetchUrlContent(
      start,
      'text/html,application/xhtml+xml,text/plain,text/calendar',
    )
  } catch (err) {
    const reason = err instanceof Error ? classifyNetworkError(err) : 'fetch_failed'
    if (reason === 'blocked_url') {
      throw new QuickAddError(400, 'unreadable', 'That URL is not allowed. Paste the text or upload a screenshot instead.')
    }
    throw new QuickAddError(400, 'unreadable', unreadableMessage(start.hostname))
  }

  let finalHost = start.hostname
  try {
    finalHost = new URL(fetched.finalUrl).hostname
  } catch {
    finalHost = start.hostname
  }

  const contentType = fetched.contentType
  const isHtml = contentType.includes('html') || contentType.includes('xhtml')
  const isText =
    contentType.includes('text/plain') ||
    contentType.includes('text/calendar') ||
    contentType.includes('json') ||
    fetched.finalUrl.toLowerCase().endsWith('.ics')
  if (!isHtml && !isText) {
    throw new QuickAddError(400, 'unreadable', unreadableMessage(finalHost))
  }

  const full = isHtml ? htmlToReadableText(fetched.body) : fetched.body.replace(/\s+/g, ' ').trim()
  if (isSocialHost(finalHost) && full.trim().length < 80) {
    throw new QuickAddError(400, 'unreadable', unreadableMessage(finalHost))
  }
  if (!full.trim()) {
    throw new QuickAddError(400, 'unreadable', unreadableMessage(finalHost))
  }
  return {
    text: full.slice(0, TEXT_CAP),
    finalUrl: fetched.finalUrl,
    truncated: full.length > TEXT_CAP,
  }
}

function todayInZone(timeZone: string): string {
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone,
  }).format(new Date())
}

function promptFor(input: ExtractInput, pageUrl: string | null): string {
  const zone = input.timeZone || 'America/New_York'
  return [
    `Today is ${todayInZone(zone)}.`,
    `Town: ${input.townName}.`,
    `Timezone for every date and time: ${zone}.`,
    pageUrl ? `Source URL: ${pageUrl}` : 'No source URL was provided.',
    '',
    'Read the material and return ONLY a JSON object, with no markdown, in this shape:',
    '{',
    '  "kind": "event" | "news" | "happy_hour" | "group",',
    '  "confidence": "high" | "medium" | "low",',
    '  "missing": ["short labels of important fields you could not find"],',
    '  "event": { "title": null, "event_type": null, "starts_at": null, "ends_at": null, "is_free": null, "price_text": null, "venue_name": null, "venue_address": null, "description": null, "event_url": null },',
    '  "news": { "title": null, "summary": null, "category": null, "source_name": null, "published_on": null, "expires_on": null },',
    '  "happy_hour": { "venue_name": null, "venue_address": null, "days": [], "start_time": null, "end_time": null, "deal": null },',
    '  "group": { "name": null, "category": null, "description": null, "meets_text": null, "join_url": null, "join_platform": null, "is_newcomer_friendly": null }',
    '}',
    '',
    'Rules:',
    '- Choose the single best kind. Fill only that object. Set the other three to null.',
    '- Never invent details you cannot see. Unknown fields stay null and are listed in missing.',
    '- Resolve relative dates such as "this Saturday" from today.',
    '- event.starts_at and event.ends_at are ISO 8601 timestamps in the timezone above.',
    '- event.event_type is one of: live_music, trivia, comedy, art, market, festival, food_drink, outdoors, fitness, community, family, workshop, nightlife, other.',
    '- event.description is 1–2 sentences in your own words.',
    '- news.summary is 1–3 sentences in your own words. Never copy sentences from the source.',
    '- news.category is one of: development, road_closure, opening, closing, community, other.',
    '- news.published_on and news.expires_on are YYYY-MM-DD.',
    '- happy_hour.days uses 0 for Sunday through 6 for Saturday.',
    '- happy_hour.start_time and happy_hour.end_time are 24-hour HH:MM.',
    '- group.category is one of: run_club, book_club, creative, newcomers, volunteer, sports, social, other.',
    '- group.join_platform is one of: heylo, instagram, luma, meetup, facebook, partiful, website, other.',
  ].join('\n')
}

function textValue(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.replace(/\s+/g, ' ').trim()
  if (!trimmed) return null
  return trimmed.slice(0, max)
}

function httpUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (!/^https?:\/\//i.test(trimmed)) return null
  try {
    const url = new URL(trimmed)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
    return url.toString().slice(0, 500)
  } catch {
    return null
  }
}

function boolValue(value: unknown): boolean | null {
  if (typeof value === 'boolean') return value
  if (value === 'true') return true
  if (value === 'false') return false
  return null
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[]): T | null {
  if (typeof value !== 'string') return null
  const normalized = value.trim().toLowerCase().replace(/[\s-]+/g, '_')
  return (allowed as readonly string[]).includes(normalized) ? (normalized as T) : null
}

function clockValue(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const match = /^(\d{1,2}):(\d{2})(?::\d{2})?(?:\s*(am|pm))?$/i.exec(value.trim())
  if (!match) return null
  let hour = Number(match[1])
  const minute = Number(match[2])
  const suffix = match[3]?.toLowerCase()
  if (suffix === 'pm' && hour < 12) hour += 12
  if (suffix === 'am' && hour === 12) hour = 0
  if (!suffix && hour > 23) return null
  if (hour > 23 || minute > 59) return null
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
}

function dateValue(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(value.trim())
  if (!match) return null
  const parsed = new Date(`${match[1]}T00:00:00Z`)
  if (Number.isNaN(parsed.getTime())) return null
  return match[1]
}

function dateTimeValue(value: unknown, timeZone: string): string | null {
  if (typeof value !== 'string') return null
  const raw = value.trim()
  if (!raw) return null
  if (/[zZ]$|[+-]\d{2}:?\d{2}$/.test(raw)) {
    const parsed = new Date(raw)
    if (Number.isNaN(parsed.getTime())) return null
    return parsed.toISOString()
  }
  const match = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2})/.exec(raw)
  if (!match) return null
  const zoned = fromZonedTime(`${match[1]}T${match[2]}:${match[3]}:00`, timeZone)
  if (Number.isNaN(zoned.getTime())) return null
  return zoned.toISOString()
}

function pushMissing(missing: string[], label: string) {
  if (!missing.includes(label)) missing.push(label)
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  return value as Record<string, unknown>
}

function parseModelJson(raw: string): unknown {
  const trimmed = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')
  try {
    return JSON.parse(trimmed) as unknown
  } catch {
    const start = trimmed.indexOf('{')
    const end = trimmed.lastIndexOf('}')
    if (start >= 0 && end > start) {
      return JSON.parse(trimmed.slice(start, end + 1)) as unknown
    }
    throw new QuickAddError(502, 'unreadable_model', 'The reader did not return usable details. Try again, or paste the text.')
  }
}

export function validateQuickAddDraft(
  value: unknown,
  timeZone: string,
  sourceUrl: string | null,
): QuickAddDraft {
  const record = asRecord(value)
  if (!record) {
    throw new QuickAddError(502, 'unreadable_model', 'The reader did not return usable details. Try again, or paste the text.')
  }
  const kind = oneOf(record.kind, ['event', 'news', 'happy_hour', 'group'] as const)
  if (!kind) {
    throw new QuickAddError(502, 'unreadable_model', 'The reader could not tell what this is. Try again, or paste the text.')
  }
  const confidence = oneOf(record.confidence, ['high', 'medium', 'low'] as const) ?? 'low'
  const missing = Array.isArray(record.missing)
    ? record.missing
        .filter((item): item is string => typeof item === 'string')
        .map((item) => cleanLabel(item, 80))
        .filter(Boolean)
        .slice(0, 20)
    : []

  const event = kind === 'event' ? readEvent(asRecord(record.event), timeZone, missing) : null
  const news = kind === 'news' ? readNews(asRecord(record.news), missing) : null
  const happyHour = kind === 'happy_hour' ? readHappyHour(asRecord(record.happy_hour), missing) : null
  const group = kind === 'group' ? readGroup(asRecord(record.group), missing) : null

  if (sourceUrl) {
    if (event && !event.event_url) event.event_url = sourceUrl
    if (group && !group.join_url) group.join_url = sourceUrl
  }

  return {
    kind,
    confidence,
    missing,
    source_url: sourceUrl,
    event,
    news,
    happy_hour: happyHour,
    group,
  }
}

function readEvent(
  record: Record<string, unknown> | null,
  timeZone: string,
  missing: string[],
): QuickAddEvent {
  const source = record ?? {}
  const event: QuickAddEvent = {
    title: textValue(source.title, 200),
    event_type: oneOf(source.event_type, EVENT_TYPES),
    starts_at: dateTimeValue(source.starts_at, timeZone),
    ends_at: dateTimeValue(source.ends_at, timeZone),
    is_free: boolValue(source.is_free),
    price_text: textValue(source.price_text, 80),
    venue_name: textValue(source.venue_name, 160),
    venue_address: textValue(source.venue_address, 240),
    description: textValue(source.description, 1000),
    event_url: httpUrl(source.event_url),
  }
  if (!event.title) pushMissing(missing, 'Title')
  if (!event.event_type) {
    event.event_type = 'other'
    pushMissing(missing, 'Event type')
  }
  if (!event.starts_at) pushMissing(missing, 'Start time')
  if (!event.venue_name) pushMissing(missing, 'Place')
  if (event.is_free == null) pushMissing(missing, 'Free or paid')
  return event
}

function readNews(record: Record<string, unknown> | null, missing: string[]): QuickAddNews {
  const source = record ?? {}
  const news: QuickAddNews = {
    title: textValue(source.title, 200),
    summary: textValue(source.summary, 600),
    category: oneOf(source.category, NEWS_CATEGORIES),
    source_name: textValue(source.source_name, 120),
    published_on: dateValue(source.published_on),
    expires_on: dateValue(source.expires_on),
  }
  if (!news.title) pushMissing(missing, 'Title')
  if (!news.summary) pushMissing(missing, 'Summary')
  if (!news.category) {
    news.category = 'other'
    pushMissing(missing, 'Category')
  }
  if (!news.source_name) pushMissing(missing, 'Source name')
  if (!news.published_on) pushMissing(missing, 'Published date')
  return news
}

function readHappyHour(record: Record<string, unknown> | null, missing: string[]): QuickAddHappyHour {
  const source = record ?? {}
  const days = Array.isArray(source.days)
    ? [...new Set(source.days.map((day) => Number(day)).filter((day) => Number.isInteger(day) && day >= 0 && day <= 6))].sort(
        (a, b) => a - b,
      )
    : []
  const hour: QuickAddHappyHour = {
    venue_name: textValue(source.venue_name, 160),
    venue_address: textValue(source.venue_address, 240),
    days,
    start_time: clockValue(source.start_time),
    end_time: clockValue(source.end_time),
    deal: textValue(source.deal, 300),
  }
  if (!hour.venue_name) pushMissing(missing, 'Place')
  if (hour.days.length === 0) pushMissing(missing, 'Days')
  if (!hour.start_time) pushMissing(missing, 'Start time')
  if (!hour.end_time) pushMissing(missing, 'End time')
  if (!hour.deal) pushMissing(missing, 'Deal')
  return hour
}

function readGroup(record: Record<string, unknown> | null, missing: string[]): QuickAddGroup {
  const source = record ?? {}
  const group: QuickAddGroup = {
    name: textValue(source.name, 160),
    category: oneOf(source.category, GROUP_CATEGORIES),
    description: textValue(source.description, 1000),
    meets_text: textValue(source.meets_text, 160),
    join_url: httpUrl(source.join_url),
    join_platform: oneOf(source.join_platform, JOIN_PLATFORMS),
    is_newcomer_friendly: boolValue(source.is_newcomer_friendly),
  }
  if (!group.name) pushMissing(missing, 'Name')
  if (!group.category) {
    group.category = 'other'
    pushMissing(missing, 'Category')
  }
  if (!group.join_platform) group.join_platform = 'website'
  if (group.is_newcomer_friendly == null) pushMissing(missing, 'Newcomer friendly')
  return group
}

type AnthropicResponse = {
  content?: Array<{ type?: string; text?: string }>
  error?: { message?: string }
}

async function askModel(prompt: string, image?: { mediaType: string; data: string }): Promise<string> {
  const apiKey = process.env.ANTHROPIC_API_KEY?.trim()
  if (!apiKey) {
    throw new QuickAddError(500, 'not_configured', 'ANTHROPIC_API_KEY is not set on the server.')
  }

  const content: Array<Record<string, unknown>> = []
  if (image) {
    content.push({
      type: 'image',
      source: { type: 'base64', media_type: image.mediaType, data: image.data },
    })
  }
  content.push({ type: 'text', text: prompt })

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 45_000)
  try {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'content-type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: modelName(),
        max_tokens: 2048,
        messages: [{ role: 'user', content }],
      }),
    })
    const payload = (await response.json().catch(() => null)) as AnthropicResponse | null
    if (!response.ok) {
      throw new QuickAddError(502, 'model_failed', 'The reader could not finish. Try again.')
    }
    const text = (payload?.content ?? [])
      .filter((block) => block.type === 'text' && typeof block.text === 'string')
      .map((block) => block.text)
      .join('\n')
      .trim()
    if (!text) {
      throw new QuickAddError(502, 'unreadable_model', 'The reader did not return usable details. Try again.')
    }
    return text
  } catch (err) {
    if (err instanceof QuickAddError) throw err
    if (err instanceof Error && err.name === 'AbortError') {
      throw new QuickAddError(504, 'timeout', 'Reading that took too long. Try again, or paste a shorter excerpt.')
    }
    throw new QuickAddError(502, 'model_failed', 'The reader could not finish. Try again.')
  } finally {
    clearTimeout(timer)
  }
}

function decodedImageBytes(data: string): number {
  const padding = data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0
  return Math.floor((data.length * 3) / 4) - padding
}

function readImage(image: { mediaType?: string; data?: string } | undefined): { mediaType: string; data: string } {
  const mediaType = image?.mediaType?.trim().toLowerCase()
  const data = image?.data?.replace(/\s/g, '') ?? ''
  if (!mediaType || !(IMAGE_TYPES as readonly string[]).includes(mediaType)) {
    throw new QuickAddError(400, 'bad_image', 'Upload a PNG, JPG, or WebP image.')
  }
  if (!data || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) {
    throw new QuickAddError(400, 'bad_image', 'That image could not be read. Try another file.')
  }
  if (decodedImageBytes(data) > MAX_IMAGE_BYTES) {
    throw new QuickAddError(400, 'bad_image', 'Images must be 5 MB or smaller.')
  }
  return { mediaType, data }
}

export async function extractQuickAdd(input: ExtractInput): Promise<QuickAddDraft> {
  const timeZone = /^[A-Za-z0-9_+\-/]{1,64}$/.test(input.timeZone) ? input.timeZone : 'America/New_York'
  const townName = cleanLabel(input.townName, 80) || 'this town'
  let sourceUrl: string | null = null
  let material = ''
  let image: { mediaType: string; data: string } | undefined
  const extraMissing: string[] = []

  if (input.mode === 'link') {
    const page = await readPageText(input.url ?? '')
    sourceUrl = page.finalUrl
    material = page.text
    if (page.truncated) extraMissing.push('Page text was shortened')
  } else if (input.mode === 'text') {
    const raw = input.text ?? ''
    if (raw.length > MAX_TEXT_INPUT) {
      throw new QuickAddError(400, 'bad_text', 'That text is too long. Paste a shorter excerpt.')
    }
    material = raw.replace(/\s+/g, ' ').trim().slice(0, TEXT_CAP)
    if (!material) {
      throw new QuickAddError(400, 'bad_text', 'Paste some text to read.')
    }
    if (raw.trim().length > TEXT_CAP) extraMissing.push('Pasted text was shortened')
  } else if (input.mode === 'image') {
    image = readImage(input.image)
  } else {
    throw new QuickAddError(400, 'bad_request', 'Choose a link, pasted text, or a screenshot.')
  }

  const prompt = [
    promptFor({ ...input, townName, timeZone }, sourceUrl),
    material ? `\nMaterial:\n${material}` : '',
  ].join('\n')
  const raw = await askModel(prompt, image)
  let parsed: unknown
  try {
    parsed = parseModelJson(raw)
  } catch (err) {
    if (err instanceof QuickAddError) throw err
    throw new QuickAddError(502, 'unreadable_model', 'The reader did not return usable details. Try again.')
  }
  const draft = validateQuickAddDraft(parsed, timeZone, sourceUrl)
  for (const label of extraMissing) pushMissing(draft.missing, label)
  return draft
}
