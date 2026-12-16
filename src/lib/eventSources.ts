import type { PostgrestError } from '@supabase/supabase-js'
import { readJsonResponse, serverErrorMessage } from './apiResponse'
import { supabase } from './supabase'
import type { ShopEventSourceWithShop } from './eventTypes'
import type { ShopTagOption } from './shops'

function formatSupabaseError(error: PostgrestError, fallback: string): string {
  return error.message || fallback
}

const SHOP_SELECT = 'id, name, city, state'

function mapSourceRow(row: Record<string, unknown>): ShopEventSourceWithShop | null {
  const shop = row.shop as ShopEventSourceWithShop['shop'] | null
  if (!shop) return null
  const { shop: _shop, ...source } = row
  return { ...(source as ShopEventSourceWithShop), shop }
}

export async function getEventSources(): Promise<ShopEventSourceWithShop[]> {
  const { data, error } = await supabase
    .from('shop_event_sources')
    .select(`*, shop:shops (${SHOP_SELECT})`)
    .order('created_at', { ascending: false })

  if (error) throw new Error(formatSupabaseError(error, 'Failed to load event sources'))

  return (data ?? [])
    .map((row) => mapSourceRow(row as Record<string, unknown>))
    .filter((row): row is ShopEventSourceWithShop => row != null)
}

export async function createEventSource(shopId: string, url: string): Promise<void> {
  const { error } = await supabase.from('shop_event_sources').insert({
    shop_id: shopId,
    url: url.trim(),
    active: true,
  })
  if (error) throw new Error(formatSupabaseError(error, 'Failed to add event source'))
}

export async function setEventSourceActive(id: string, active: boolean): Promise<void> {
  const { error } = await supabase.from('shop_event_sources').update({ active }).eq('id', id)
  if (error) throw new Error(formatSupabaseError(error, 'Failed to update event source'))
}

export async function deleteEventSource(id: string): Promise<void> {
  const { error } = await supabase.from('shop_event_sources').delete().eq('id', id)
  if (error) throw new Error(formatSupabaseError(error, 'Failed to delete event source'))
}

export type SyncEventSourceSummary = {
  added: number
  updated: number
  cancelled: number
  skippedWrongCity: number
  failedSources: Array<{ sourceId: string; status: string; url: string }>
}

export async function syncEventSourceNow(
  sourceId: string,
  accessToken: string,
): Promise<SyncEventSourceSummary> {
  const response = await fetch('/api/sync-event-source', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ sourceId }),
  })

  const payload = await readJsonResponse<
    SyncEventSourceSummary & { error?: string; detail?: string }
  >(response)
  if (!response.ok) {
    if (!payload) {
      throw new Error(serverErrorMessage(response.status))
    }
    throw new Error(payload.detail ?? payload.error ?? 'sync_failed')
  }
  if (!payload) {
    throw new Error(serverErrorMessage(response.status))
  }
  return payload
}

export function formatShopOptionLabel(shop: ShopTagOption): string {
  const location = [shop.city, shop.state].filter(Boolean).join(', ')
  return location ? `${shop.name} · ${location}` : shop.name
}
