import 'dotenv/config'
import { authorKey } from '../api/_lib/authorNormalize.js'
import { getServiceSupabase } from '../api/_lib/supabaseAdmin.js'
import { getMetroAreaBySlug } from '../src/lib/metroAreas.js'

async function main(): Promise<void> {
  const metro = getMetroAreaBySlug('new-york-city')
  if (!metro) throw new Error('Missing NYC metro config')

  const supabase = getServiceSupabase()
  const { data: shopRows, error: shopError } = await supabase.rpc('shops_within_miles', {
    center_lat: metro.lat,
    center_lng: metro.lng,
    radius_miles: metro.radiusMiles,
  })
  if (shopError) throw shopError

  const shopIds = (shopRows ?? []).map((row: { shop_id: string }) => row.shop_id)
  if (shopIds.length === 0) {
    console.log(JSON.stringify({ uniqueLocalAuthors: 0, authors: [] }))
    return
  }

  const cutoff = new Date()
  cutoff.setDate(cutoff.getDate() - 1)
  const end = new Date()
  end.setDate(end.getDate() + 30)

  const { data: events, error: eventError } = await supabase
    .from('shop_events')
    .select('people')
    .in('shop_id', shopIds)
    .eq('status', 'published')
    .gte('starts_at', cutoff.toISOString())
    .lte('starts_at', end.toISOString())

  if (eventError) throw eventError

  const seen = new Set<string>()
  const names: string[] = []
  for (const row of events ?? []) {
    for (const person of (row.people as string[]) ?? []) {
      const name = person.trim()
      if (!name) continue
      const key = authorKey(name)
      if (!key || seen.has(key)) continue
      seen.add(key)
      names.push(name)
    }
  }

  names.sort((a, b) => a.localeCompare(b))

  console.log(
    JSON.stringify(
      {
        metro: metro.name,
        shopsInMetro: shopIds.length,
        eventsInPool: events?.length ?? 0,
        uniqueLocalAuthors: names.length,
        authors: names,
      },
      null,
      2,
    ),
  )
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
