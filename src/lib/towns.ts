import { assertSupabaseConfigured } from './env'
import { supabase } from './supabase'

export type Town = {
  slug: string
  name: string
  state: string
  lat: number
  lng: number
  timezone: string
  hero_image: string
  is_live: boolean
  sort_order: number
}

const TOWN_COLUMNS =
  'slug, name, state, lat, lng, timezone, hero_image, is_live, sort_order'

export function townLabel(town: Pick<Town, 'name' | 'state'>): string {
  return `${town.name}, ${town.state}`
}

export async function listTowns(): Promise<Town[]> {
  assertSupabaseConfigured()
  const { data, error } = await supabase
    .from('towns')
    .select(TOWN_COLUMNS)
    .order('sort_order', { ascending: true })

  if (error) throw error
  return data ?? []
}

let liveTownsRequest: Promise<Town[]> | null = null

export function listLiveTowns(): Promise<Town[]> {
  if (!liveTownsRequest) {
    liveTownsRequest = listTowns()
      .then((towns) => towns.filter((town) => town.is_live))
      .catch((error) => {
        liveTownsRequest = null
        throw error
      })
  }
  return liveTownsRequest
}

export async function getTownBySlug(slug: string | undefined): Promise<Town | null> {
  if (!slug) return null
  assertSupabaseConfigured()
  const { data, error } = await supabase
    .from('towns')
    .select(TOWN_COLUMNS)
    .eq('slug', slug)
    .maybeSingle()

  if (error) throw error
  return data
}
