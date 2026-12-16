import type { PostgrestError } from '@supabase/supabase-js'
import { formatPassportMonthYear } from './stampUtils'
import { formatRateLimitSubmitError } from './submitErrors'
import { supabase } from './supabase'
import { sanitizeVisitDrawing, type VisitDrawing } from './visitDrawing'
import { deleteVisitPhotoStorage } from './visitPhotos'
import type { Shop, ShopType } from '../types/database'

const PASSPORT_LIST_VISIT_COLUMNS =
  'id, user_id, shop_id, visited_on, vibes, journal, best_find, photo_path, created_at, updated_at'

function formatSupabaseError(error: PostgrestError, fallback: string): string {
  return error.message || fallback
}

export const VISIT_VIBES = [
  'Cozy',
  'Literary',
  'Chaotic',
  'Minimalist',
  'Community hub',
  'Good place to linger',
  'Worth a special trip',
  'Great for digging',
] as const

export type VisitVibe = (typeof VISIT_VIBES)[number]

export type ShopVisit = {
  id: string
  user_id: string
  shop_id: string
  visited_on: string
  vibes: string[]
  journal: string | null
  best_find: string | null
  photo_path: string | null
  drawing?: VisitDrawing | null
  created_at: string
  updated_at: string
}

export type PassportVisit = ShopVisit & {
  shop: Shop
}

export type PassportSave = {
  user_id: string
  shop_id: string
  created_at: string
  shop: Shop
}

export type PassportStats = {
  stampCount: number
  shopCount: number
  cityCount: number
  stateCount: number
  wantToGoCount: number
}

type ShopVisitRow = Omit<ShopVisit, 'drawing'> & {
  drawing?: unknown
  shops: Shop | Shop[] | null
}

type ShopSaveRow = {
  user_id: string
  shop_id: string
  created_at: string
  shops: Shop | Shop[] | null
}

function shopFromRow(row: { shops: Shop | Shop[] | null }): Shop {
  const shop = row.shops
  if (!shop) throw new Error('Shop not found for passport row')
  if (Array.isArray(shop)) return shop[0]
  return shop
}

export async function getUserVisitCountForShop(
  userId: string,
  shopId: string,
): Promise<number> {
  const { count, error } = await supabase
    .from('shop_visits')
    .select('*', { count: 'exact', head: true })
    .eq('user_id', userId)
    .eq('shop_id', shopId)

  if (error) throw new Error(formatSupabaseError(error, 'Failed to load visit history'))
  return count ?? 0
}

export async function isShopSaved(userId: string, shopId: string): Promise<boolean> {
  const { data, error } = await supabase
    .from('shop_saves')
    .select('shop_id')
    .eq('user_id', userId)
    .eq('shop_id', shopId)
    .maybeSingle()

  if (error) throw new Error(formatSupabaseError(error, 'Failed to check saved shop'))
  return Boolean(data)
}

export async function saveShop(userId: string, shopId: string): Promise<void> {
  const { error } = await supabase.from('shop_saves').upsert({
    user_id: userId,
    shop_id: shopId,
  })

  if (error) throw new Error(formatSupabaseError(error, 'Failed to save shop'))
}

export async function unsaveShop(userId: string, shopId: string): Promise<void> {
  const { error } = await supabase
    .from('shop_saves')
    .delete()
    .eq('user_id', userId)
    .eq('shop_id', shopId)

  if (error) throw new Error(formatSupabaseError(error, 'Failed to remove saved shop'))
}

export async function logShopVisit(input: {
  userId: string
  shopId: string
  visitedOn: string
  vibes: VisitVibe[]
}): Promise<ShopVisit> {
  const { data, error } = await supabase
    .from('shop_visits')
    .insert({
      user_id: input.userId,
      shop_id: input.shopId,
      visited_on: input.visitedOn,
      vibes: input.vibes,
    })
    .select('*')
    .single()

  if (error) throw new Error(formatRateLimitSubmitError(error, 'Failed to log visit'))

  await supabase
    .from('shop_saves')
    .delete()
    .eq('user_id', input.userId)
    .eq('shop_id', input.shopId)

  return data
}

export async function getPassportVisits(userId: string): Promise<PassportVisit[]> {
  const { data, error } = await supabase
    .from('shop_visits')
    .select(`${PASSPORT_LIST_VISIT_COLUMNS}, shops(*)`)
    .eq('user_id', userId)
    .order('visited_on', { ascending: false })
    .order('created_at', { ascending: false })

  if (error) throw new Error(formatSupabaseError(error, 'Failed to load passport stamps'))

  return ((data ?? []) as ShopVisitRow[]).map((row) => mapPassportVisitRow(row))
}

function mapPassportVisitRow(row: ShopVisitRow, includeDrawing = false): PassportVisit {
  return {
    id: row.id,
    user_id: row.user_id,
    shop_id: row.shop_id,
    visited_on: row.visited_on,
    vibes: row.vibes ?? [],
    journal: row.journal ?? null,
    best_find: row.best_find ?? null,
    photo_path: row.photo_path ?? null,
    drawing: includeDrawing ? sanitizeVisitDrawing(row.drawing) : undefined,
    created_at: row.created_at,
    updated_at: row.updated_at,
    shop: shopFromRow(row),
  }
}

export async function getPassportVisitById(
  userId: string,
  visitId: string,
): Promise<PassportVisit | null> {
  const { data, error } = await supabase
    .from('shop_visits')
    .select('*, shops(*)')
    .eq('id', visitId)
    .eq('user_id', userId)
    .maybeSingle()

  if (error) throw new Error(formatSupabaseError(error, 'Failed to load visit'))

  if (!data) return null
  return mapPassportVisitRow(data as ShopVisitRow, true)
}

export async function updateVisitJournal(input: {
  userId: string
  visitId: string
  journal: string | null
  bestFind: string | null
  photoPath: string | null
  drawing: VisitDrawing | null
}): Promise<ShopVisit> {
  const { data, error } = await supabase
    .from('shop_visits')
    .update({
      journal: input.journal?.trim() || null,
      best_find: input.bestFind?.trim() || null,
      photo_path: input.photoPath,
      drawing: input.drawing,
    })
    .eq('id', input.visitId)
    .eq('user_id', input.userId)
    .select('*')
    .single()

  if (error) throw new Error(formatSupabaseError(error, 'Failed to save journal'))

  return data
}

export async function deleteShopVisit(
  userId: string,
  visitId: string,
  photoPath: string | null,
): Promise<void> {
  if (photoPath?.trim()) {
    await deleteVisitPhotoStorage(photoPath)
  }

  const { error } = await supabase
    .from('shop_visits')
    .delete()
    .eq('id', visitId)
    .eq('user_id', userId)

  if (error) throw new Error(formatSupabaseError(error, 'Failed to delete visit'))
}

export function visitHasJournalContent(visit: Pick<ShopVisit, 'journal' | 'best_find' | 'photo_path'>): boolean {
  return Boolean(visit.journal?.trim() || visit.best_find?.trim() || visit.photo_path?.trim())
}

export function getJournalPreview(journal: string | null | undefined, maxLines = 3): string {
  if (!journal?.trim()) return ''
  return journal.split('\n').slice(0, maxLines).join('\n')
}

export async function getPassportSaves(userId: string): Promise<PassportSave[]> {
  const { data, error } = await supabase
    .from('shop_saves')
    .select('user_id, shop_id, created_at, shops(*)')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })

  if (error) throw new Error(formatSupabaseError(error, 'Failed to load saved shops'))

  return ((data ?? []) as ShopSaveRow[]).map((row) => ({
    user_id: row.user_id,
    shop_id: row.shop_id,
    created_at: row.created_at,
    shop: shopFromRow(row),
  }))
}

export function computePassportStats(
  visits: PassportVisit[],
  saves: PassportSave[],
): PassportStats {
  const shops = new Set<string>()
  const cities = new Set<string>()
  const states = new Set<string>()

  for (const visit of visits) {
    shops.add(visit.shop_id)
    if (visit.shop.city?.trim()) cities.add(visit.shop.city.trim())
    if (visit.shop.state?.trim()) states.add(visit.shop.state.trim())
  }

  return {
    stampCount: visits.length,
    shopCount: shops.size,
    cityCount: cities.size,
    stateCount: states.size,
    wantToGoCount: saves.length,
  }
}

export function groupPassportVisitsByCity(visits: PassportVisit[]): Map<string, PassportVisit[]> {
  const grouped = new Map<string, PassportVisit[]>()

  for (const visit of visits) {
    const city = visit.shop.city?.trim() || 'Unknown city'
    const existing = grouped.get(city) ?? []
    existing.push(visit)
    grouped.set(city, existing)
  }

  return new Map(
    [...grouped.entries()].sort((a, b) => {
      const latestA = a[1][0]?.visited_on ?? ''
      const latestB = b[1][0]?.visited_on ?? ''
      return latestB.localeCompare(latestA) || a[0].localeCompare(b[0])
    }),
  )
}

export function groupPassportSavesByCity(saves: PassportSave[]): Map<string, PassportSave[]> {
  const grouped = new Map<string, PassportSave[]>()

  for (const save of saves) {
    const city = save.shop.city?.trim() || 'Unknown city'
    const existing = grouped.get(city) ?? []
    existing.push(save)
    grouped.set(city, existing)
  }

  return new Map([...grouped.entries()].sort((a, b) => a[0].localeCompare(b[0])))
}

export function chunkPassportStamps<T>(items: T[], pageSize = 8): T[][] {
  const pages: T[][] = []
  for (let index = 0; index < items.length; index += pageSize) {
    pages.push(items.slice(index, index + pageSize))
  }
  return pages.length > 0 ? pages : [[]]
}

export function formatPassportPageMonth(visits: PassportVisit[]): string {
  const first = visits[0]
  if (!first) return ''
  return formatPassportMonthYear(first.visited_on)
}

export type PassportShopType = ShopType
