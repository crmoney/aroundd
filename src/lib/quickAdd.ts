import { utcIsoToZonedParts, zonedLocalPartsToUtcIso } from './eventDateTime'
import { SHOP_EVENT_TYPES, type ShopEventType } from './eventTypes'
import {
  GROUP_CATEGORIES,
  JOIN_PLATFORMS,
  NEWS_CATEGORIES,
  isHttpUrl,
  type GroupCategory,
  type JoinPlatform,
  type NewsCategory,
} from './hubContent'
import { readJsonResponse, serverErrorMessage } from './apiResponse'
import { supabase } from './supabase'
import type { ShopTagOption } from './shops'

export type QuickAddKind = 'event' | 'news' | 'happy_hour' | 'group'
export type QuickAddConfidence = 'high' | 'medium' | 'low'
export type QuickAddMode = 'link' | 'text' | 'image'

export type QuickAddDraft = {
  kind: QuickAddKind
  confidence: QuickAddConfidence
  missing: string[]
  source_url: string | null
  event: {
    title: string | null
    event_type: ShopEventType | null
    starts_at: string | null
    ends_at: string | null
    is_free: boolean | null
    price_text: string | null
    venue_name: string | null
    venue_address: string | null
    description: string | null
    event_url: string | null
  } | null
  news: {
    title: string | null
    summary: string | null
    category: NewsCategory | null
    source_name: string | null
    published_on: string | null
    expires_on: string | null
  } | null
  happy_hour: {
    venue_name: string | null
    venue_address: string | null
    days: number[]
    start_time: string | null
    end_time: string | null
    deal: string | null
  } | null
  group: {
    name: string | null
    category: GroupCategory | null
    description: string | null
    meets_text: string | null
    join_url: string | null
    join_platform: JoinPlatform | null
    is_newcomer_friendly: boolean | null
  } | null
}

export type EventReview = {
  kind: 'event'
  shop: ShopTagOption | null
  venueName: string
  venueAddress: string
  title: string
  event_type: ShopEventType
  peopleText: string
  date: string
  startTime: string
  endTime: string
  timezone: string
  is_free: boolean
  price_text: string
  event_url: string
  description: string
  status: 'published' | 'cancelled'
}

export type NewsReview = {
  kind: 'news'
  title: string
  summary: string
  category: NewsCategory
  source_name: string
  source_url: string
  published_on: string
  expires_on: string
}

export type HappyHourReview = {
  kind: 'happy_hour'
  shop: ShopTagOption | null
  venueName: string
  venueAddress: string
  days: number[]
  start_time: string
  end_time: string
  deal: string
  notes: string
  source_url: string
  last_verified_at: string | null
}

export type GroupReview = {
  kind: 'group'
  name: string
  category: GroupCategory
  description: string
  meets_text: string
  neighborhood: string
  join_url: string
  join_platform: JoinPlatform
  is_newcomer_friendly: boolean
  last_verified_at: string | null
}

export type QuickAddReview = EventReview | NewsReview | HappyHourReview | GroupReview

export type StoredQuickAdd = {
  townSlug: string
  sourceUrl: string | null
  confidence: QuickAddConfidence
  missing: string[]
  form: QuickAddReview
}

const STORAGE_KEY = 'aroundd.quickAdd'

function asEventType(value: string | null): ShopEventType {
  if (value && (SHOP_EVENT_TYPES as readonly string[]).includes(value)) return value as ShopEventType
  return 'other'
}

function asNewsCategory(value: string | null): NewsCategory {
  if (value && (NEWS_CATEGORIES as readonly string[]).includes(value)) return value as NewsCategory
  return 'other'
}

function asGroupCategory(value: string | null): GroupCategory {
  if (value && (GROUP_CATEGORIES as readonly string[]).includes(value)) return value as GroupCategory
  return 'other'
}

function asPlatform(value: string | null): JoinPlatform {
  if (value && (JOIN_PLATFORMS as readonly string[]).includes(value)) return value as JoinPlatform
  return 'website'
}

function clockParts(iso: string | null, timeZone: string): { date: string; time: string } {
  if (!iso) return { date: '', time: '' }
  const parsed = new Date(iso)
  if (Number.isNaN(parsed.getTime())) return { date: '', time: '' }
  return utcIsoToZonedParts(parsed.toISOString(), timeZone)
}

export function reviewFromDraft(draft: QuickAddDraft, timeZone: string): QuickAddReview {
  if (draft.kind === 'event') {
    const event = draft.event
    const start = clockParts(event?.starts_at ?? null, timeZone)
    const end = clockParts(event?.ends_at ?? null, timeZone)
    return {
      kind: 'event',
      shop: null,
      venueName: event?.venue_name ?? '',
      venueAddress: event?.venue_address ?? '',
      title: event?.title ?? '',
      event_type: asEventType(event?.event_type ?? null),
      peopleText: '',
      date: start.date,
      startTime: start.time,
      endTime: end.date && end.date === start.date ? end.time : '',
      timezone: timeZone,
      is_free: event?.is_free === true,
      price_text: event?.price_text ?? '',
      event_url: event?.event_url ?? draft.source_url ?? '',
      description: event?.description ?? '',
      status: 'published',
    }
  }
  if (draft.kind === 'news') {
    const news = draft.news
    return {
      kind: 'news',
      title: news?.title ?? '',
      summary: news?.summary ?? '',
      category: asNewsCategory(news?.category ?? null),
      source_name: news?.source_name ?? '',
      source_url: draft.source_url ?? '',
      published_on: news?.published_on ?? '',
      expires_on: news?.expires_on ?? '',
    }
  }
  if (draft.kind === 'happy_hour') {
    const hour = draft.happy_hour
    return {
      kind: 'happy_hour',
      shop: null,
      venueName: hour?.venue_name ?? '',
      venueAddress: hour?.venue_address ?? '',
      days: hour?.days ?? [],
      start_time: hour?.start_time ?? '',
      end_time: hour?.end_time ?? '',
      deal: hour?.deal ?? '',
      notes: '',
      source_url: draft.source_url ?? '',
      last_verified_at: null,
    }
  }
  const group = draft.group
  return {
    kind: 'group',
    name: group?.name ?? '',
    category: asGroupCategory(group?.category ?? null),
    description: group?.description ?? '',
    meets_text: group?.meets_text ?? '',
    neighborhood: '',
    join_url: group?.join_url ?? draft.source_url ?? '',
    join_platform: asPlatform(group?.join_platform ?? null),
    is_newcomer_friendly: group?.is_newcomer_friendly === true,
    last_verified_at: null,
  }
}

export function blankReview(kind: QuickAddKind, sourceUrl: string | null, timeZone: string): QuickAddReview {
  return reviewFromDraft(
    {
      kind,
      confidence: 'low',
      missing: [],
      source_url: sourceUrl,
      event: null,
      news: null,
      happy_hour: null,
      group: null,
    },
    timeZone,
  )
}

export function writeQuickAddDraft(value: StoredQuickAdd) {
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify(value))
}

export function readQuickAddDraft(): StoredQuickAdd | null {
  const raw = sessionStorage.getItem(STORAGE_KEY)
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as StoredQuickAdd
    if (!parsed || typeof parsed !== 'object' || !parsed.form || !parsed.townSlug) return null
    return parsed
  } catch {
    return null
  }
}

export function clearQuickAddDraft() {
  sessionStorage.removeItem(STORAGE_KEY)
}

function normalizeTitle(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^\w\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function titlesSimilar(left: string, right: string): boolean {
  const a = normalizeTitle(left)
  const b = normalizeTitle(right)
  if (!a || !b) return false
  if (a === b) return true
  if (a.length >= 8 && b.length >= 8 && (a.includes(b) || b.includes(a))) return true
  return false
}

function nextDate(isoDate: string): string {
  const [year, month, day] = isoDate.split('-').map((part) => Number(part))
  const date = new Date(Date.UTC(year, (month || 1) - 1, day || 1))
  date.setUTCDate(date.getUTCDate() + 1)
  return date.toISOString().slice(0, 10)
}

async function sourceUrlSaved(
  table: 'shop_events' | 'news_items' | 'happy_hours',
  url: string,
): Promise<boolean> {
  const { data, error } = await supabase.from(table).select('id').eq('source_url', url).limit(1)
  if (error) return false
  return (data ?? []).length > 0
}

export async function findQuickAddDuplicates(form: QuickAddReview, sourceUrl: string | null): Promise<string[]> {
  const messages: string[] = []
  if (form.kind === 'event') {
    const urls = [sourceUrl, form.event_url].filter((url): url is string => Boolean(url && isHttpUrl(url)))
    for (const url of [...new Set(urls)]) {
      const saved = await sourceUrlSaved('shop_events', url)
      if (saved) {
        messages.push('An event with this source link is already saved.')
        break
      }
      const { data } = await supabase.from('shop_events').select('id').eq('event_url', url).limit(1)
      if ((data ?? []).length > 0) {
        messages.push('An event with this link is already saved.')
        break
      }
    }
    if (form.shop && form.date && form.title.trim()) {
      const zone = form.timezone || 'America/New_York'
      const start = zonedLocalPartsToUtcIso(form.date, '00:00', zone)
      const end = zonedLocalPartsToUtcIso(nextDate(form.date), '00:00', zone)
      const { data } = await supabase
        .from('shop_events')
        .select('title')
        .eq('shop_id', form.shop.id)
        .gte('starts_at', start)
        .lt('starts_at', end)
      const match = (data ?? []).find((row) => titlesSimilar(String(row.title ?? ''), form.title))
      if (match) {
        messages.push(`An event with a similar title is already saved at this place on this day: ${String(match.title)}`)
      }
    }
  }
  if (form.kind === 'news') {
    const url = form.source_url.trim()
    if (isHttpUrl(url) && (await sourceUrlSaved('news_items', url))) {
      messages.push('A news item with this source link is already saved.')
    }
  }
  if (form.kind === 'happy_hour') {
    const url = form.source_url.trim() || sourceUrl || ''
    if (isHttpUrl(url) && (await sourceUrlSaved('happy_hours', url))) {
      messages.push('A happy hour with this source link is already saved.')
    }
  }
  if (form.kind === 'group') {
    const url = form.join_url.trim()
    if (isHttpUrl(url)) {
      const { data } = await supabase.from('community_groups').select('id').eq('join_url', url).limit(1)
      if ((data ?? []).length > 0) messages.push('A group with this join link is already saved.')
    }
  }
  return messages
}

export async function requestQuickAddExtract(
  accessToken: string,
  body: {
    townName: string
    timeZone: string
    mode: QuickAddMode
    url?: string
    text?: string
    image?: { mediaType: string; data: string }
  },
): Promise<QuickAddDraft> {
  let response: Response
  try {
    response = await fetch('/api/quick-add-extract', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify(body),
    })
  } catch {
    throw new Error('Quick add could not reach the server. Run it with the Vercel CLI so /api works.')
  }

  const payload = await readJsonResponse<QuickAddDraft & { error?: string; message?: string }>(response)
  if (!response.ok) {
    if (response.status === 404) {
      throw new Error('Quick add could not reach /api. The Vite server alone does not run it. Use the Vercel CLI.')
    }
    throw new Error(payload?.message || serverErrorMessage(response.status))
  }
  if (!payload?.kind) {
    throw new Error(payload?.message || 'The reader did not return usable details.')
  }
  return payload
}

export function normalizePlaceName(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^\w\s]/g, ' ')
    .replace(/\b(the|a|an)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function placeNamesMatch(left: string, right: string): boolean {
  const a = normalizePlaceName(left)
  const b = normalizePlaceName(right)
  if (!a || !b) return false
  return a === b || a.includes(b) || b.includes(a)
}
