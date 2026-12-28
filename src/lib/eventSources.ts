import type { PostgrestError } from '@supabase/supabase-js'
import { readJsonResponse, serverErrorMessage } from './apiResponse'
import { friendlySourceStatus } from './sourceStatus'
import { supabase } from './supabase'
import type { EventSourceKind, ShopEventSourceWithShop } from './eventTypes'
import type { ShopTagOption } from './shops'

function formatSupabaseError(error: PostgrestError, fallback: string): string {
  return error.message || fallback
}

const SHOP_SELECT = 'id, name, city, state, town'

function mapSourceRow(row: Record<string, unknown>): ShopEventSourceWithShop {
  const shopRaw = row.shop as ShopEventSourceWithShop['shop'] | ShopEventSourceWithShop['shop'][]
  const shop = Array.isArray(shopRaw) ? (shopRaw[0] ?? null) : (shopRaw ?? null)
  const { shop: _shop, ...source } = row
  return {
    ...(source as ShopEventSourceWithShop),
    kind: (source.kind as EventSourceKind | null) ?? 'venue_page',
    auto_publish: source.auto_publish === true,
    shop,
  }
}

/** The town a source fills: its own town, or its place's town. */
export function eventSourceTown(source: ShopEventSourceWithShop): string | null {
  return source.town ?? source.shop?.town ?? null
}

export function eventSourceLabel(source: ShopEventSourceWithShop): string {
  if (source.label?.trim()) return source.label.trim()
  if (source.shop) return source.shop.name
  try {
    return new URL(source.url).hostname.replace(/^www\./, '')
  } catch {
    return source.url
  }
}

export async function getEventSources(): Promise<ShopEventSourceWithShop[]> {
  const { data, error } = await supabase
    .from('shop_event_sources')
    .select(`*, shop:shops (${SHOP_SELECT})`)
    .order('created_at', { ascending: false })

  if (error) throw new Error(formatSupabaseError(error, 'Failed to load event sources'))
  return (data ?? []).map((row) => mapSourceRow(row as Record<string, unknown>))
}

export type EventSourceInput = {
  town: string
  kind: EventSourceKind
  shopId: string | null
  url: string
  label: string | null
  autoPublish: boolean
}

export async function createEventSource(input: EventSourceInput): Promise<void> {
  const { error } = await supabase.from('shop_event_sources').insert({
    town: input.town,
    kind: input.kind,
    shop_id: input.shopId,
    url: input.url.trim(),
    label: input.label?.trim() || null,
    auto_publish: input.autoPublish,
    active: true,
  })
  if (error) throw new Error(formatSupabaseError(error, 'Failed to add event source'))
}

export async function updateEventSource(
  id: string,
  patch: Partial<{ active: boolean; auto_publish: boolean }>,
): Promise<void> {
  const { error } = await supabase.from('shop_event_sources').update(patch).eq('id', id)
  if (error) throw new Error(formatSupabaseError(error, 'Failed to update event source'))
}

/** Supabase reports a delete that row-level security filtered out as success with no rows. */
export function deleteResultError(
  error: PostgrestError | null,
  deletedRows: unknown[] | null,
  fallback: string,
): Error | null {
  if (error) {
    const detail = [error.message, error.details, error.hint].filter(Boolean).join(' ')
    if (error.code === '23503') {
      return new Error(`Other rows still point at this source, so the database refused the delete: ${detail}`)
    }
    return new Error(detail || fallback)
  }
  if (!deletedRows || deletedRows.length === 0) {
    return new Error(
      'Nothing was deleted. The database did not let this account delete the row (row-level security), or it was already gone.',
    )
  }
  return null
}

export async function deleteEventSource(id: string): Promise<void> {
  const { data, error } = await supabase.from('shop_event_sources').delete().eq('id', id).select('id')
  const failure = deleteResultError(error, data, 'Failed to delete event source')
  if (failure) throw failure
}

export type SyncEventSourceSummary = {
  sourcesChecked: number
  addedPending: number
  addedPublished: number
  updated: number
  skippedDuplicate: number
  saveErrors: number
  failedSources: Array<{ sourceId: string; status: string; url: string; error: string | null }>
  sourceResults: Array<{ foundCount: number }>
}

/** How a single "Check now" went. `ok` is false when the source itself failed (blocked, timeout, ...). */
export type SourceCheckOutcome = {
  ok: boolean
  status: string
  message: string
  detail: string | null
}

export type SourceCheckResponse<T> = {
  check: SourceCheckOutcome
  /** Null when the check hit the time limit before finishing. */
  summary: T | null
}

function checkRequestError(status: number): string {
  if (status === 502 || status === 504) return friendlySourceStatus('timeout')
  return serverErrorMessage(status)
}

/** POST to an admin sync endpoint with the signed-in user's token. */
export async function postAdminSync<T>(path: string, sourceId: string): Promise<SourceCheckResponse<T>> {
  const { data: sessionData } = await supabase.auth.getSession()
  const token = sessionData.session?.access_token
  if (!token) throw new Error('Sign in again to run a check.')

  let response: Response
  try {
    response = await fetch(path, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ sourceId }),
    })
  } catch {
    throw new Error("Couldn't reach the server. Check your connection and try again.")
  }

  const payload = await readJsonResponse<Partial<SourceCheckResponse<T>> & { message?: string; error?: string }>(
    response,
  )
  if (!response.ok || !payload?.check) {
    throw new Error(payload?.message ?? payload?.error ?? checkRequestError(response.status))
  }
  return { check: payload.check, summary: payload.summary ?? null }
}

export function syncEventSourceNow(sourceId: string): Promise<SourceCheckResponse<SyncEventSourceSummary>> {
  return postAdminSync<SyncEventSourceSummary>('/api/sync-event-source', sourceId)
}

export function formatShopOptionLabel(shop: ShopTagOption): string {
  const location = [shop.city, shop.state].filter(Boolean).join(', ')
  return location ? `${shop.name} · ${location}` : shop.name
}
