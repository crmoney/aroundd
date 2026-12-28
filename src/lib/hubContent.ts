import { assertSupabaseConfigured } from './env'
import { htmlToPlainText, plainTextOrNull } from './plainText'
import { supabase } from './supabase'

export type PublishStatus = 'published' | 'hidden'

export type PlaceRef = {
  id: string
  name: string
  neighborhood: string | null
}

export type HappyHour = {
  id: string
  town: string
  shop_id: string
  days: number[]
  start_time: string
  end_time: string
  deal: string
  notes: string | null
  source_url: string | null
  last_verified_at: string | null
  status: PublishStatus
  shop: PlaceRef | null
}

export type HappyHourInput = {
  town: string
  shop_id: string
  days: number[]
  start_time: string
  end_time: string
  deal: string
  notes: string | null
  source_url: string | null
  last_verified_at: string | null
  status: PublishStatus
  created_by?: string | null
}

export const GROUP_CATEGORIES = [
  'run_club',
  'book_club',
  'creative',
  'newcomers',
  'volunteer',
  'sports',
  'social',
  'other',
] as const

export type GroupCategory = (typeof GROUP_CATEGORIES)[number]

export const GROUP_CATEGORY_LABELS: Record<GroupCategory, string> = {
  run_club: 'Run club',
  book_club: 'Book club',
  creative: 'Creative',
  newcomers: 'Newcomers',
  volunteer: 'Volunteer',
  sports: 'Sports',
  social: 'Social',
  other: 'Other',
}

export const JOIN_PLATFORMS = [
  'heylo',
  'instagram',
  'luma',
  'meetup',
  'facebook',
  'partiful',
  'website',
  'other',
] as const

export type JoinPlatform = (typeof JOIN_PLATFORMS)[number]

export const JOIN_PLATFORM_LABELS: Record<JoinPlatform, string> = {
  heylo: 'Heylo',
  instagram: 'Instagram',
  luma: 'Luma',
  meetup: 'Meetup',
  facebook: 'Facebook',
  partiful: 'Partiful',
  website: 'Website',
  other: 'Other',
}

export type CommunityGroup = {
  id: string
  town: string
  name: string
  category: GroupCategory
  description: string | null
  meets_text: string | null
  neighborhood: string | null
  join_url: string | null
  join_platform: JoinPlatform | null
  is_newcomer_friendly: boolean
  last_verified_at: string | null
  status: PublishStatus
}

export type CommunityGroupInput = {
  town: string
  name: string
  category: GroupCategory
  description: string | null
  meets_text: string | null
  neighborhood: string | null
  join_url: string | null
  join_platform: JoinPlatform | null
  is_newcomer_friendly: boolean
  last_verified_at: string | null
  status: PublishStatus
  created_by?: string | null
}

export const NEWS_CATEGORIES = [
  'development',
  'road_closure',
  'opening',
  'closing',
  'community',
  'other',
] as const

export type NewsCategory = (typeof NEWS_CATEGORIES)[number]

export const NEWS_CATEGORY_LABELS: Record<NewsCategory, string> = {
  development: 'Development',
  road_closure: 'Road closure',
  opening: 'Opening',
  closing: 'Closing',
  community: 'Community',
  other: 'Other',
}

export type NewsItem = {
  id: string
  town: string
  title: string
  summary: string | null
  category: NewsCategory
  source_name: string
  source_url: string
  published_on: string
  expires_on: string | null
  status: NewsStatus
}

export type NewsStatus = PublishStatus | 'pending'

export type NewsItemInput = {
  town: string
  title: string
  summary: string | null
  category: NewsCategory
  source_name: string
  source_url: string
  published_on: string
  expires_on: string | null
  status: NewsStatus
  created_by?: string | null
}

export type Guide = {
  id: string
  town: string
  title: string
  slug: string
  subtitle: string | null
  body: string
  sort_order: number
  status: PublishStatus
}

export type GuideInput = {
  town: string
  title: string
  slug: string
  subtitle: string | null
  body: string
  sort_order: number
  status: PublishStatus
}

export type TownWeekEvent = {
  id: string
  title: string
  event_type: string
  starts_at: string
  ends_at: string | null
  timezone: string
  is_free: boolean
  event_url: string | null
  status: 'published' | 'cancelled'
  venue_name: string | null
  shop: { name: string; neighborhood: string | null } | null
}

function one<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null
  return value ?? null
}

function todayIso(): string {
  const now = new Date()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}

export async function listTownWeekEvents(townSlug: string): Promise<TownWeekEvent[]> {
  assertSupabaseConfigured()
  const start = new Date()
  const end = new Date(start.getTime() + 7 * 24 * 60 * 60 * 1000)
  const { data, error } = await supabase
    .from('shop_events')
    .select(
      'id, title, event_type, starts_at, ends_at, timezone, is_free, event_url, status, venue_name, shop:shops!shop_events_shop_id_fkey(name, neighborhood, is_archived)',
    )
    .eq('town', townSlug)
    .in('status', ['published', 'cancelled'])
    .gte('starts_at', start.toISOString())
    .lte('starts_at', end.toISOString())
    .order('starts_at', { ascending: true })
    .limit(12)

  if (error) throw error
  type WeekShop = { name: string; neighborhood: string | null; is_archived: boolean }
  const events: TownWeekEvent[] = []
  for (const row of data ?? []) {
    const shop = one(row.shop as WeekShop | WeekShop[] | null)
    if (shop?.is_archived) continue
    events.push({
      id: row.id,
      title: htmlToPlainText(row.title),
      event_type: row.event_type,
      starts_at: row.starts_at,
      ends_at: row.ends_at,
      timezone: row.timezone,
      is_free: row.is_free,
      event_url: row.event_url,
      status: row.status === 'cancelled' ? 'cancelled' : 'published',
      venue_name: plainTextOrNull(row.venue_name),
      shop: shop ? { name: shop.name, neighborhood: shop.neighborhood ?? null } : null,
    })
  }
  return events.slice(0, 8)
}

const HAPPY_HOUR_SELECT =
  'id, town, shop_id, days, start_time, end_time, deal, notes, source_url, last_verified_at, status, shop:shops(id, name, neighborhood)'

function mapHappyHour(row: Record<string, unknown>): HappyHour {
  const shop = one(row.shop as PlaceRef | PlaceRef[] | null)
  return {
    id: String(row.id),
    town: String(row.town),
    shop_id: String(row.shop_id),
    days: Array.isArray(row.days) ? row.days.map(Number) : [],
    start_time: String(row.start_time),
    end_time: String(row.end_time),
    deal: String(row.deal ?? ''),
    notes: row.notes != null ? String(row.notes) : null,
    source_url: row.source_url != null ? String(row.source_url) : null,
    last_verified_at: row.last_verified_at != null ? String(row.last_verified_at) : null,
    status: row.status === 'hidden' ? 'hidden' : 'published',
    shop,
  }
}

export async function listHappyHours(townSlug: string, includeHidden = false): Promise<HappyHour[]> {
  assertSupabaseConfigured()
  let query = supabase.from('happy_hours').select(HAPPY_HOUR_SELECT).eq('town', townSlug)
  if (!includeHidden) query = query.eq('status', 'published')
  const { data, error } = await query
  if (error) throw error
  return (data ?? []).map((row) => mapHappyHour(row as Record<string, unknown>))
}

export async function listAllHappyHours(): Promise<HappyHour[]> {
  assertSupabaseConfigured()
  const { data, error } = await supabase
    .from('happy_hours')
    .select(HAPPY_HOUR_SELECT)
    .order('town')
  if (error) throw error
  return (data ?? []).map((row) => mapHappyHour(row as Record<string, unknown>))
}

export async function saveHappyHour(id: string | null, input: HappyHourInput): Promise<void> {
  assertSupabaseConfigured()
  const payload = {
    town: input.town,
    shop_id: input.shop_id,
    days: input.days,
    start_time: input.start_time,
    end_time: input.end_time,
    deal: input.deal,
    notes: input.notes,
    source_url: input.source_url,
    last_verified_at: input.last_verified_at,
    status: input.status,
    ...(id ? {} : { created_by: input.created_by ?? null }),
  }
  const query = id
    ? supabase.from('happy_hours').update(payload).eq('id', id)
    : supabase.from('happy_hours').insert(payload)
  const { error } = await query
  if (error) throw error
}

export async function setHappyHourStatus(id: string, status: PublishStatus): Promise<void> {
  assertSupabaseConfigured()
  const { error } = await supabase.from('happy_hours').update({ status }).eq('id', id)
  if (error) throw error
}

export async function markHappyHourVerified(id: string): Promise<string> {
  assertSupabaseConfigured()
  const last_verified_at = new Date().toISOString()
  const { error } = await supabase.from('happy_hours').update({ last_verified_at }).eq('id', id)
  if (error) throw error
  return last_verified_at
}

const GROUP_SELECT =
  'id, town, name, category, description, meets_text, neighborhood, join_url, join_platform, is_newcomer_friendly, last_verified_at, status'

function mapGroup(row: Record<string, unknown>): CommunityGroup {
  const category = String(row.category) as GroupCategory
  const platform = row.join_platform != null ? (String(row.join_platform) as JoinPlatform) : null
  return {
    id: String(row.id),
    town: String(row.town),
    name: String(row.name),
    category,
    description: row.description != null ? String(row.description) : null,
    meets_text: row.meets_text != null ? String(row.meets_text) : null,
    neighborhood: row.neighborhood != null ? String(row.neighborhood) : null,
    join_url: row.join_url != null ? String(row.join_url) : null,
    join_platform: platform,
    is_newcomer_friendly: Boolean(row.is_newcomer_friendly),
    last_verified_at: row.last_verified_at != null ? String(row.last_verified_at) : null,
    status: row.status === 'hidden' ? 'hidden' : 'published',
  }
}

export async function listGroups(townSlug: string): Promise<CommunityGroup[]> {
  assertSupabaseConfigured()
  const { data, error } = await supabase
    .from('community_groups')
    .select(GROUP_SELECT)
    .eq('town', townSlug)
    .eq('status', 'published')
    .order('name')
  if (error) throw error
  return (data ?? []).map((row) => mapGroup(row as Record<string, unknown>))
}

export async function listAllGroups(): Promise<CommunityGroup[]> {
  assertSupabaseConfigured()
  const { data, error } = await supabase
    .from('community_groups')
    .select(GROUP_SELECT)
    .order('name')
  if (error) throw error
  return (data ?? []).map((row) => mapGroup(row as Record<string, unknown>))
}

export async function saveGroup(id: string | null, input: CommunityGroupInput): Promise<void> {
  assertSupabaseConfigured()
  const payload = {
    town: input.town,
    name: input.name,
    category: input.category,
    description: input.description,
    meets_text: input.meets_text,
    neighborhood: input.neighborhood,
    join_url: input.join_url,
    join_platform: input.join_platform,
    is_newcomer_friendly: input.is_newcomer_friendly,
    last_verified_at: input.last_verified_at,
    status: input.status,
    ...(id ? {} : { created_by: input.created_by ?? null }),
  }
  const query = id
    ? supabase.from('community_groups').update(payload).eq('id', id)
    : supabase.from('community_groups').insert(payload)
  const { error } = await query
  if (error) throw error
}

export async function setGroupStatus(id: string, status: PublishStatus): Promise<void> {
  assertSupabaseConfigured()
  const { error } = await supabase.from('community_groups').update({ status }).eq('id', id)
  if (error) throw error
}

export async function markGroupVerified(id: string): Promise<string> {
  assertSupabaseConfigured()
  const last_verified_at = new Date().toISOString()
  const { error } = await supabase
    .from('community_groups')
    .update({ last_verified_at })
    .eq('id', id)
  if (error) throw error
  return last_verified_at
}

const NEWS_SELECT =
  'id, town, title, summary, category, source_name, source_url, published_on, expires_on, status'

function mapNews(row: Record<string, unknown>): NewsItem {
  return {
    id: String(row.id),
    town: String(row.town),
    title: String(row.title),
    summary: row.summary != null ? String(row.summary) : null,
    category: String(row.category) as NewsCategory,
    source_name: String(row.source_name ?? ''),
    source_url: String(row.source_url ?? ''),
    published_on: String(row.published_on),
    expires_on: row.expires_on != null ? String(row.expires_on) : null,
    status: row.status === 'hidden' || row.status === 'pending' ? row.status : 'published',
  }
}

export async function listCurrentNews(townSlug: string): Promise<NewsItem[]> {
  assertSupabaseConfigured()
  const today = todayIso()
  const { data, error } = await supabase
    .from('news_items')
    .select(NEWS_SELECT)
    .eq('town', townSlug)
    .eq('status', 'published')
    .or(`expires_on.is.null,expires_on.gte.${today}`)
    .order('published_on', { ascending: false })
    .limit(5)
  if (error) throw error
  return (data ?? []).map((row) => mapNews(row as Record<string, unknown>))
}

export async function listAllNews(): Promise<NewsItem[]> {
  assertSupabaseConfigured()
  const { data, error } = await supabase
    .from('news_items')
    .select(NEWS_SELECT)
    .order('published_on', { ascending: false })
  if (error) throw error
  return (data ?? []).map((row) => mapNews(row as Record<string, unknown>))
}

export async function saveNews(id: string | null, input: NewsItemInput): Promise<void> {
  assertSupabaseConfigured()
  const payload = {
    town: input.town,
    title: input.title,
    summary: input.summary,
    category: input.category,
    source_name: input.source_name,
    source_url: input.source_url,
    published_on: input.published_on,
    expires_on: input.expires_on,
    status: input.status,
    ...(id ? {} : { created_by: input.created_by ?? null }),
  }
  const query = id
    ? supabase.from('news_items').update(payload).eq('id', id)
    : supabase.from('news_items').insert(payload)
  const { error } = await query
  if (error) throw error
}

export async function setNewsStatus(id: string, status: NewsStatus): Promise<void> {
  assertSupabaseConfigured()
  const { error } = await supabase.from('news_items').update({ status }).eq('id', id)
  if (error) throw error
}

const GUIDE_SELECT = 'id, town, title, slug, subtitle, body, sort_order, status'

function mapGuide(row: Record<string, unknown>): Guide {
  return {
    id: String(row.id),
    town: String(row.town),
    title: String(row.title),
    slug: String(row.slug),
    subtitle: row.subtitle != null ? String(row.subtitle) : null,
    body: String(row.body ?? ''),
    sort_order: Number(row.sort_order ?? 0),
    status: row.status === 'hidden' ? 'hidden' : 'published',
  }
}

export async function listGuides(townSlug: string): Promise<Guide[]> {
  assertSupabaseConfigured()
  const { data, error } = await supabase
    .from('guides')
    .select(GUIDE_SELECT)
    .eq('town', townSlug)
    .eq('status', 'published')
    .order('sort_order', { ascending: true })
  if (error) throw error
  return (data ?? []).map((row) => mapGuide(row as Record<string, unknown>))
}

export async function listAllGuides(): Promise<Guide[]> {
  assertSupabaseConfigured()
  const { data, error } = await supabase
    .from('guides')
    .select(GUIDE_SELECT)
    .order('sort_order', { ascending: true })
  if (error) throw error
  return (data ?? []).map((row) => mapGuide(row as Record<string, unknown>))
}

export async function getPublishedGuide(townSlug: string, slug: string): Promise<Guide | null> {
  assertSupabaseConfigured()
  const { data, error } = await supabase
    .from('guides')
    .select(GUIDE_SELECT)
    .eq('town', townSlug)
    .eq('slug', slug)
    .eq('status', 'published')
    .maybeSingle()
  if (error) throw error
  return data ? mapGuide(data as Record<string, unknown>) : null
}

export async function saveGuide(id: string | null, input: GuideInput): Promise<void> {
  assertSupabaseConfigured()
  const payload = {
    town: input.town,
    title: input.title,
    slug: input.slug,
    subtitle: input.subtitle,
    body: input.body,
    sort_order: input.sort_order,
    status: input.status,
  }
  const query = id
    ? supabase.from('guides').update(payload).eq('id', id)
    : supabase.from('guides').insert(payload)
  const { error } = await query
  if (error) throw error
}

export async function setGuideStatus(id: string, status: PublishStatus): Promise<void> {
  assertSupabaseConfigured()
  const { error } = await supabase.from('guides').update({ status }).eq('id', id)
  if (error) throw error
}

export function formatPublishedDate(value: string): string {
  const [year, month, day] = value.slice(0, 10).split('-').map((part) => Number.parseInt(part, 10))
  if (!year || !month || !day) return value
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date(year, month - 1, day))
}

export function isHttpUrl(value: string): boolean {
  return value.startsWith('http://') || value.startsWith('https://')
}

export function recordErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) return err.message
  if (err && typeof err === 'object' && 'message' in err && typeof err.message === 'string') {
    return err.message
  }
  return fallback
}
