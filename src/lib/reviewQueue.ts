import { assertSupabaseConfigured } from './env'
import { htmlToPlainText, plainTextOrNull } from './plainText'
import { supabase } from './supabase'
import type { NewsCategory } from './hubContent'

export type PendingEvent = {
  id: string
  title: string
  event_type: string
  starts_at: string
  timezone: string
  is_free: boolean
  price_text: string | null
  event_url: string | null
  town: string | null
  venue_name: string | null
  venue_address: string | null
  source_id: string | null
  source_url: string | null
  created_at: string
  shop: { id: string; name: string } | null
}

export type PendingNews = {
  id: string
  town: string
  title: string
  summary: string | null
  category: NewsCategory
  source_name: string
  source_url: string
  published_on: string
  expires_on: string | null
  news_source_id: string | null
  created_at: string | null
}

export type ReviewSourceRef = {
  id: string
  label: string
  url: string
  auto_publish: boolean
}

export type ReviewQueue = {
  events: PendingEvent[]
  news: PendingNews[]
  eventSources: Map<string, ReviewSourceRef>
  newsSources: Map<string, ReviewSourceRef>
}

function one<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null
  return value ?? null
}

function hostLabel(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

export async function countPendingReview(): Promise<number> {
  assertSupabaseConfigured()
  const [events, news] = await Promise.all([
    supabase.from('shop_events').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
    supabase.from('news_items').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
  ])
  if (events.error) throw events.error
  if (news.error) throw news.error
  return (events.count ?? 0) + (news.count ?? 0)
}

export async function loadReviewQueue(): Promise<ReviewQueue> {
  assertSupabaseConfigured()
  const [eventsResult, newsResult] = await Promise.all([
    supabase
      .from('shop_events')
      .select(
        'id, title, event_type, starts_at, timezone, is_free, price_text, event_url, town, venue_name, venue_address, source_id, source_url, created_at, shop:shops!shop_events_shop_id_fkey(id, name)',
      )
      .eq('status', 'pending')
      .order('created_at', { ascending: false })
      .limit(500),
    supabase
      .from('news_items')
      .select(
        'id, town, title, summary, category, source_name, source_url, published_on, expires_on, news_source_id, created_at',
      )
      .eq('status', 'pending')
      .order('created_at', { ascending: false })
      .limit(500),
  ])
  if (eventsResult.error) throw eventsResult.error
  if (newsResult.error) throw newsResult.error

  const events = (eventsResult.data ?? []).map((row) => {
    const event = row as unknown as PendingEvent
    return {
      ...event,
      title: htmlToPlainText(event.title),
      venue_name: plainTextOrNull(event.venue_name),
      venue_address: plainTextOrNull(event.venue_address),
      price_text: plainTextOrNull(event.price_text),
      shop: one(row.shop as PendingEvent['shop'] | PendingEvent['shop'][]),
    }
  })
  const news = (newsResult.data ?? []) as PendingNews[]

  const eventSourceIds = [...new Set(events.map((row) => row.source_id).filter((id): id is string => Boolean(id)))]
  const newsSourceIds = [...new Set(news.map((row) => row.news_source_id).filter((id): id is string => Boolean(id)))]

  const [eventSourceRows, newsSourceRows] = await Promise.all([
    eventSourceIds.length
      ? supabase
          .from('shop_event_sources')
          .select('id, url, label, auto_publish, shop:shops(name)')
          .in('id', eventSourceIds)
      : Promise.resolve({ data: [], error: null }),
    newsSourceIds.length
      ? supabase.from('news_sources').select('id, name, feed_url, auto_publish').in('id', newsSourceIds)
      : Promise.resolve({ data: [], error: null }),
  ])
  if (eventSourceRows.error) throw eventSourceRows.error
  if (newsSourceRows.error) throw newsSourceRows.error

  const eventSources = new Map<string, ReviewSourceRef>()
  for (const row of (eventSourceRows.data ?? []) as Array<Record<string, unknown>>) {
    const shop = one(row.shop as { name: string } | { name: string }[] | null)
    const url = String(row.url)
    eventSources.set(String(row.id), {
      id: String(row.id),
      label: (row.label as string | null)?.trim() || shop?.name || hostLabel(url),
      url,
      auto_publish: row.auto_publish === true,
    })
  }

  const newsSources = new Map<string, ReviewSourceRef>()
  for (const row of (newsSourceRows.data ?? []) as Array<Record<string, unknown>>) {
    newsSources.set(String(row.id), {
      id: String(row.id),
      label: String(row.name),
      url: String(row.feed_url),
      auto_publish: row.auto_publish === true,
    })
  }

  return { events, news, eventSources, newsSources }
}

export type ReviewKind = 'event' | 'news'

function tableFor(kind: ReviewKind): 'shop_events' | 'news_items' {
  return kind === 'event' ? 'shop_events' : 'news_items'
}

export async function setReviewItemStatus(
  kind: ReviewKind,
  id: string,
  status: 'published' | 'hidden',
): Promise<void> {
  assertSupabaseConfigured()
  const { error } = await supabase.from(tableFor(kind)).update({ status }).eq('id', id)
  if (error) throw error
}

export async function approveAllFromSource(kind: ReviewKind, sourceId: string): Promise<number> {
  assertSupabaseConfigured()
  const column = kind === 'event' ? 'source_id' : 'news_source_id'
  const { data, error } = await supabase
    .from(tableFor(kind))
    .update({ status: 'published' })
    .eq(column, sourceId)
    .eq('status', 'pending')
    .select('id')
  if (error) throw error
  return (data ?? []).length
}

/** Future items from this source publish automatically; everything waiting now is approved. */
export async function trustSource(kind: ReviewKind, sourceId: string): Promise<number> {
  assertSupabaseConfigured()
  const sourceTable = kind === 'event' ? 'shop_event_sources' : 'news_sources'
  const { error } = await supabase.from(sourceTable).update({ auto_publish: true }).eq('id', sourceId)
  if (error) throw error
  return approveAllFromSource(kind, sourceId)
}
