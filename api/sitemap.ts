import { createClient } from '@supabase/supabase-js'
import type { VercelRequest, VercelResponse } from '@vercel/node'
import blogPosts from './blog-posts.json' with { type: 'json' }

const DEFAULT_SITE_URL = 'https://attyc.co'

type BlogPostManifestEntry = {
  slug: string
  date: string
}

type SitemapEntry = {
  loc: string
  lastmod?: string
  changefreq?: 'always' | 'hourly' | 'daily' | 'weekly' | 'monthly' | 'yearly' | 'never'
  priority?: number
}

function getSiteUrl(): string {
  const fromEnv = process.env.VITE_SITE_URL?.trim() || process.env.SITE_URL?.trim()
  if (fromEnv) {
    return fromEnv.replace(/\/+$/, '')
  }
  return DEFAULT_SITE_URL
}

function normalizeSupabaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, '').replace(/\/rest\/v1\/?$/, '')
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function buildSitemapXml(entries: SitemapEntry[]): string {
  const body = entries
    .map((entry) => {
      const parts = [`  <url>`, `    <loc>${escapeXml(entry.loc)}</loc>`]
      if (entry.lastmod) {
        parts.push(`    <lastmod>${escapeXml(entry.lastmod)}</lastmod>`)
      }
      if (entry.changefreq) {
        parts.push(`    <changefreq>${entry.changefreq}</changefreq>`)
      }
      if (entry.priority != null) {
        parts.push(`    <priority>${entry.priority.toFixed(1)}</priority>`)
      }
      parts.push('  </url>')
      return parts.join('\n')
    })
    .join('\n')

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`
}

function getBlogEntries(): SitemapEntry[] {
  const siteUrl = getSiteUrl()

  const posts = blogPosts as BlogPostManifestEntry[]
  return posts.map((post) => ({
    loc: `${siteUrl}/blog/${post.slug}`,
    lastmod: post.date,
    changefreq: 'monthly' as const,
    priority: 0.7,
  }))
}

async function getUpcomingEventEntries(): Promise<SitemapEntry[]> {
  const supabaseUrl = process.env.VITE_SUPABASE_URL
  const supabaseAnonKey = process.env.VITE_SUPABASE_ANON_KEY

  if (!supabaseUrl || !supabaseAnonKey) {
    return []
  }

  const supabase = createClient(normalizeSupabaseUrl(supabaseUrl), supabaseAnonKey)
  const siteUrl = getSiteUrl()
  const cutoff = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString()
  const now = Date.now()

  const { data, error } = await supabase
    .from('shop_events')
    .select('id, updated_at, starts_at, ends_at')
    .eq('status', 'published')
    .gte('starts_at', cutoff)
    .order('starts_at')

  if (error) {
    throw error
  }

  return (data ?? [])
    .filter((row) => {
      const end = row.ends_at
        ? new Date(row.ends_at).getTime()
        : new Date(row.starts_at).getTime()
      return end >= now
    })
    .map((event) => ({
      loc: `${siteUrl}/events/${event.id}`,
      lastmod: event.updated_at?.slice(0, 10),
      changefreq: 'weekly' as const,
      priority: 0.7,
    }))
}

/** Keep in sync with src/lib/eventCity.ts */
function slugifyCityForSitemap(city: string): string {
  return city
    .trim()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[''.]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

const US_STATE_CODES = new Set([
  'AL', 'AK', 'AZ', 'AR', 'CA', 'CO', 'CT', 'DE', 'DC', 'FL', 'GA', 'HI', 'ID', 'IL', 'IN', 'IA', 'KS',
  'KY', 'LA', 'ME', 'MD', 'MA', 'MI', 'MN', 'MS', 'MO', 'MT', 'NE', 'NV', 'NH', 'NJ', 'NM', 'NY', 'NC',
  'ND', 'OH', 'OK', 'OR', 'PA', 'RI', 'SC', 'SD', 'TN', 'TX', 'UT', 'VT', 'VA', 'WA', 'WV', 'WI', 'WY',
])

function eventCitySlugForSitemap(city: string, state: string | null | undefined): string {
  const cityPart = slugifyCityForSitemap(city)
  const st = state?.trim().toLowerCase()
  if (st && st.length === 2 && US_STATE_CODES.has(st.toUpperCase())) {
    return `${cityPart}-${st}`
  }
  return cityPart
}

/** Keep in sync with src/lib/metroAreas.ts */
const METRO_AREAS_SITEMAP = [
  { slug: 'new-york-city', lat: 40.758, lng: -73.9855, radiusMiles: 25 },
  { slug: 'los-angeles', lat: 34.0522, lng: -118.2437, radiusMiles: 25 },
  { slug: 'bay-area', lat: 37.7749, lng: -122.4194, radiusMiles: 25 },
  { slug: 'chicago', lat: 41.8781, lng: -87.6298, radiusMiles: 25 },
  { slug: 'atlanta', lat: 33.749, lng: -84.388, radiusMiles: 25 },
  { slug: 'philadelphia', lat: 39.9526, lng: -75.1652, radiusMiles: 25 },
  { slug: 'washington-dc', lat: 38.9072, lng: -77.0369, radiusMiles: 25 },
  { slug: 'miami', lat: 25.7617, lng: -80.1918, radiusMiles: 25 },
  { slug: 'san-diego', lat: 32.7157, lng: -117.1611, radiusMiles: 25 },
  { slug: 'denver', lat: 39.7392, lng: -104.9903, radiusMiles: 25 },
  { slug: 'savannah', lat: 32.0809, lng: -81.0912, radiusMiles: 25 },
  { slug: 'charleston', lat: 32.7765, lng: -79.9311, radiusMiles: 25 },
] as const

async function getEventAreaPageEntries(): Promise<SitemapEntry[]> {
  const supabaseUrl = process.env.VITE_SUPABASE_URL
  const supabaseAnonKey = process.env.VITE_SUPABASE_ANON_KEY

  if (!supabaseUrl || !supabaseAnonKey) {
    return []
  }

  const supabase = createClient(normalizeSupabaseUrl(supabaseUrl), supabaseAnonKey)
  const siteUrl = getSiteUrl()
  const cutoff = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString()
  const end = new Date()
  end.setDate(end.getDate() + 30)
  const today = new Date().toISOString().slice(0, 10)

  const entries: SitemapEntry[] = []

  for (const area of METRO_AREAS_SITEMAP) {
    const { data, error } = await supabase.rpc('count_published_events_near', {
      p_lat: area.lat,
      p_lng: area.lng,
      p_radius_miles: area.radiusMiles,
      p_starts_after: cutoff,
      p_starts_before: end.toISOString(),
    })
    if (error) {
      console.warn(`Sitemap area count failed for ${area.slug}:`, error.message)
      continue
    }
    const count = typeof data === 'number' ? data : Number(data)
    if (!Number.isFinite(count) || count <= 0) continue
    entries.push({
      loc: `${siteUrl}/events/area/${area.slug}`,
      lastmod: today,
      changefreq: 'daily',
      priority: 0.82,
    })
  }

  return entries
}

async function getEventCityPageEntries(): Promise<SitemapEntry[]> {
  const supabaseUrl = process.env.VITE_SUPABASE_URL
  const supabaseAnonKey = process.env.VITE_SUPABASE_ANON_KEY

  if (!supabaseUrl || !supabaseAnonKey) {
    return []
  }

  const supabase = createClient(normalizeSupabaseUrl(supabaseUrl), supabaseAnonKey)
  const siteUrl = getSiteUrl()
  const cutoff = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString()
  const end = new Date()
  end.setDate(end.getDate() + 30)

  const { data, error } = await supabase
    .from('shop_events')
    .select('shop:shops!inner(city, state, is_archived)')
    .eq('status', 'published')
    .gte('starts_at', cutoff)
    .lte('starts_at', end.toISOString())

  if (error) {
    throw error
  }

  const slugs = new Set<string>()
  for (const row of data ?? []) {
    const shopRaw = row.shop as unknown
    const shop = (Array.isArray(shopRaw) ? shopRaw[0] : shopRaw) as {
      city: string | null
      state: string | null
      is_archived?: boolean
    } | null
    if (!shop || shop.is_archived) continue
    const city = shop.city?.trim()
    if (!city) continue
    const slug = eventCitySlugForSitemap(city, shop.state)
    if (slug) slugs.add(slug)
  }

  const today = new Date().toISOString().slice(0, 10)
  return [...slugs].map((slug) => ({
    loc: `${siteUrl}/events/${slug}`,
    lastmod: today,
    changefreq: 'daily' as const,
    priority: 0.8,
  }))
}

function authorKeyForSitemap(name: string): string {
  return name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[''.,]/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function authorSlugForSitemap(name: string): string {
  const key = authorKeyForSitemap(name)
  return key ? key.replace(/\s+/g, '-') : ''
}

async function getAuthorPageEntries(): Promise<SitemapEntry[]> {
  const supabaseUrl = process.env.VITE_SUPABASE_URL
  const supabaseAnonKey = process.env.VITE_SUPABASE_ANON_KEY

  if (!supabaseUrl || !supabaseAnonKey) {
    return []
  }

  const supabase = createClient(normalizeSupabaseUrl(supabaseUrl), supabaseAnonKey)
  const siteUrl = getSiteUrl()
  const cutoff = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString()
  const end = new Date()
  end.setDate(end.getDate() + 90)
  const today = new Date().toISOString().slice(0, 10)

  const { data, error } = await supabase
    .from('shop_events')
    .select('people, shop:shops!inner(is_archived)')
    .eq('status', 'published')
    .gte('starts_at', cutoff)
    .lte('starts_at', end.toISOString())

  if (error) {
    throw error
  }

  const slugs = new Set<string>()
  for (const row of data ?? []) {
    const shopRaw = row.shop as { is_archived?: boolean } | null
    if (shopRaw?.is_archived) continue
    for (const person of (row.people as string[]) ?? []) {
      const slug = authorSlugForSitemap(person)
      if (slug) slugs.add(slug)
    }
  }

  return [...slugs].map((slug) => ({
    loc: `${siteUrl}/authors/${slug}`,
    lastmod: today,
    changefreq: 'weekly' as const,
    priority: 0.75,
  }))
}

async function getShopEntries(): Promise<SitemapEntry[]> {
  const supabaseUrl = process.env.VITE_SUPABASE_URL
  const supabaseAnonKey = process.env.VITE_SUPABASE_ANON_KEY

  if (!supabaseUrl || !supabaseAnonKey) {
    return []
  }

  const supabase = createClient(normalizeSupabaseUrl(supabaseUrl), supabaseAnonKey)
  const siteUrl = getSiteUrl()

  const { data, error } = await supabase
    .from('shops')
    .select('id')
    // Exclude permanently closed shops from search engine indexing.
    .eq('is_closed', false)
    .eq('is_archived', false)
    .order('id')

  if (error) {
    throw error
  }

  return (data ?? []).map((shop) => ({
    loc: `${siteUrl}/shops/${shop.id}`,
    changefreq: 'weekly' as const,
    priority: 0.8,
  }))
}

export default async function handler(_req: VercelRequest, res: VercelResponse) {
  try {
    const siteUrl = getSiteUrl()
    const today = new Date().toISOString().slice(0, 10)

    // Passport routes (/passport, /passport/visits/*) are private and intentionally omitted.
    const staticEntries: SitemapEntry[] = [
      { loc: `${siteUrl}/`, lastmod: today, changefreq: 'weekly', priority: 1.0 },
      { loc: `${siteUrl}/shops`, lastmod: today, changefreq: 'daily', priority: 0.9 },
      { loc: `${siteUrl}/events`, lastmod: today, changefreq: 'daily', priority: 0.85 },
      { loc: `${siteUrl}/shops/add`, lastmod: today, changefreq: 'monthly', priority: 0.6 },
      { loc: `${siteUrl}/about`, lastmod: today, changefreq: 'monthly', priority: 0.7 },
      { loc: `${siteUrl}/our-story`, lastmod: today, changefreq: 'yearly', priority: 0.6 },
      { loc: `${siteUrl}/methodology`, lastmod: today, changefreq: 'monthly', priority: 0.7 },
      { loc: `${siteUrl}/blog`, lastmod: today, changefreq: 'weekly', priority: 0.8 },
      { loc: `${siteUrl}/privacy`, lastmod: today, changefreq: 'yearly', priority: 0.3 },
      { loc: `${siteUrl}/terms`, lastmod: today, changefreq: 'yearly', priority: 0.3 },
      { loc: `${siteUrl}/accessibility`, lastmod: today, changefreq: 'yearly', priority: 0.3 },
    ]

    const [shopEntries, eventEntries, eventCityEntries, eventAreaEntries, authorEntries, blogEntries] =
      await Promise.all([
        getShopEntries(),
        getUpcomingEventEntries(),
        getEventCityPageEntries(),
        getEventAreaPageEntries(),
        getAuthorPageEntries(),
        Promise.resolve(getBlogEntries()),
      ])

    const xml = buildSitemapXml([
      ...staticEntries,
      ...shopEntries,
      ...eventEntries,
      ...eventCityEntries,
      ...eventAreaEntries,
      ...authorEntries,
      ...blogEntries,
    ])

    res.setHeader('Content-Type', 'application/xml; charset=utf-8')
    res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400')
    res.status(200).send(xml)
  } catch (error) {
    console.error('Sitemap generation failed:', error)
    res.status(500).send('Failed to generate sitemap')
  }
}
