import type { NewShopInput, Shop } from '../types/database'
import {
  buildIlikePattern,
  buildOrIlikeFilter,
  hasShopSearchTerms,
  parseShopSearchInput,
} from './postgrestFilter'
import { assertSupabaseConfigured } from './env'
import { supabase } from './supabase'
const SHOP_COLUMNS =
  'id, name, address, lat, lng, city, state, phone, email, hours, website, google_place_id, created_by, is_closed, is_archived, town, neighborhood'

export type ShopTagOption = Pick<Shop, 'id' | 'name' | 'city' | 'state'>

export async function findShopByGooglePlaceId(googlePlaceId: string): Promise<Shop | null> {
  assertSupabaseConfigured()
  const { data, error } = await supabase
    .from('shops')
    .select(SHOP_COLUMNS)
    .eq('google_place_id', googlePlaceId)
    .limit(1)
    .maybeSingle()

  if (error) throw error
  return data
}

export async function getShopById(shopId: string): Promise<Shop | null> {
  assertSupabaseConfigured()
  const { data, error } = await supabase
    .from('shops')
    .select(SHOP_COLUMNS)
    .eq('id', shopId)
    .maybeSingle()

  if (error) throw error
  return data
}

export async function listPlaces(): Promise<Shop[]> {
  assertSupabaseConfigured()
  const { data, error } = await supabase.from('shops').select(SHOP_COLUMNS).order('name')
  if (error) throw error
  return data ?? []
}

export async function searchPlacesInTown(
  townSlug: string,
  query: string,
  limit = 8,
): Promise<ShopTagOption[]> {
  const term = query.trim()
  if (!term) return []
  assertSupabaseConfigured()
  const { data, error } = await supabase
    .from('shops')
    .select('id, name, city, state')
    .eq('town', townSlug)
    .eq('is_closed', false)
    .eq('is_archived', false)
    .ilike('name', buildIlikePattern(term))
    .order('name')
    .limit(limit)
  if (error) throw error
  return data ?? []
}

export async function searchShopsForTagging(query: string, limit = 10): Promise<ShopTagOption[]> {
  const parsed = parseShopSearchInput(query)
  if (!hasShopSearchTerms(parsed)) return []
  assertSupabaseConfigured()

  let builder = supabase
    .from('shops')
    .select('id, name, city, state')
    .eq('is_closed', false)
    .eq('is_archived', false)

  if (parsed.nameTerm && parsed.cityTerm) {
    builder = builder
      .ilike('name', buildIlikePattern(parsed.nameTerm))
      .ilike('city', buildIlikePattern(parsed.cityTerm))
  } else {
    const term = parsed.nameTerm || parsed.cityTerm || ''
    builder = builder.or(buildOrIlikeFilter(['name', 'city'], term))
  }

  const { data, error } = await builder.order('name').limit(limit)
  if (error) throw error
  return data ?? []
}

export async function createShop(input: NewShopInput): Promise<Shop> {
  assertSupabaseConfigured()
  const { data, error } = await supabase
    .from('shops')
    .insert({
      name: input.name,
      address: input.address,
      lat: input.lat,
      lng: input.lng,
      city: input.city,
      state: input.state,
      phone: input.phone,
      hours: input.hours,
      website: input.website,
      google_place_id: input.google_place_id,
      created_by: input.created_by,
      town: input.town,
      neighborhood: input.neighborhood,
      is_closed: false,
      is_archived: false,
    })
    .select(SHOP_COLUMNS)
    .single()

  if (error) throw error
  return data
}
