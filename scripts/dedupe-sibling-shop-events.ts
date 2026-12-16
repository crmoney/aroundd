import 'dotenv/config'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  normalizeSiblingEventTitleKey,
  pickShopForEventLocation,
  type ShopLocationFields,
} from '../api/_lib/eventNormalize.js'
import { getServiceSupabase } from '../api/_lib/supabaseAdmin.js'
import { normalizeWebsiteHost } from '../api/_lib/websiteHost.js'

type ShopRow = ShopLocationFields & {
  website: string | null
}

type EventRow = {
  id: string
  shop_id: string
  title: string
  starts_at: string
  status: string
  created_at: string
  source_url: string | null
}

type DuplicateGroup = {
  host: string
  titleKey: string
  startsAt: string
  events: EventRow[]
  shops: ShopRow[]
  sourceShopId: string
}

function parseArgs(): { apply: boolean } {
  const apply = process.argv.includes('--apply')
  return { apply }
}

async function loadShops(supabase: SupabaseClient): Promise<ShopRow[]> {
  const { data, error } = await supabase
    .from('shops')
    .select('id, name, city, state, address, website')
    .eq('is_archived', false)
  if (error) throw error
  return (data ?? []) as ShopRow[]
}

async function loadSourceShopIdsByHost(
  supabase: SupabaseClient,
): Promise<Map<string, Set<string>>> {
  const { data, error } = await supabase
    .from('shop_event_sources')
    .select('shop_id, url, active')
    .eq('active', true)
  if (error) throw error

  const byHost = new Map<string, Set<string>>()
  for (const row of data ?? []) {
    const host = normalizeWebsiteHost(String(row.url ?? ''))
    if (!host) continue
    const set = byHost.get(host) ?? new Set<string>()
    set.add(String(row.shop_id))
    byHost.set(host, set)
  }
  return byHost
}

function sourceShopForHost(
  host: string,
  shopIds: string[],
  sourceOwners: Map<string, Set<string>>,
): string {
  const owners = sourceOwners.get(host)
  if (owners) {
    for (const shopId of shopIds) {
      if (owners.has(shopId)) return shopId
    }
  }
  return [...shopIds].sort()[0]
}

function chooseKeeper(
  group: DuplicateGroup,
): { keepId: string; hideIds: string[] } {
  const { events, shops, sourceShopId } = group
  const siblings = shops.filter((shop) => shop.id !== sourceShopId)
  const sourceShop = shops.find((shop) => shop.id === sourceShopId) ?? shops[0]
  const sampleTitle = events[0]?.title ?? ''

  const preferredShopId = pickShopForEventLocation(
    { title: sampleTitle },
    sourceShop,
    siblings,
  ).id

  const ranked = [...events].sort((a, b) => {
    const aPreferred = a.shop_id === preferredShopId ? 0 : 1
    const bPreferred = b.shop_id === preferredShopId ? 0 : 1
    if (aPreferred !== bPreferred) return aPreferred - bPreferred
    return a.created_at.localeCompare(b.created_at)
  })

  const keep = ranked[0]
  const hideIds = ranked.slice(1).map((row) => row.id)
  return { keepId: keep.id, hideIds }
}

async function main(): Promise<void> {
  const { apply } = parseArgs()
  const supabase = getServiceSupabase()
  const shops = await loadShops(supabase)
  const sourceOwners = await loadSourceShopIdsByHost(supabase)

  const shopsByHost = new Map<string, ShopRow[]>()
  for (const shop of shops) {
    const host = normalizeWebsiteHost(shop.website ?? '')
    if (!host) continue
    const list = shopsByHost.get(host) ?? []
    list.push(shop)
    shopsByHost.set(host, list)
  }

  const duplicateGroups: DuplicateGroup[] = []
  let duplicateEventCount = 0

  for (const [host, hostShops] of shopsByHost) {
    if (hostShops.length < 2) continue
    const shopIds = hostShops.map((shop) => shop.id)
    const sourceShopId = sourceShopForHost(host, shopIds, sourceOwners)

    const { data: events, error } = await supabase
      .from('shop_events')
      .select('id, shop_id, title, starts_at, status, created_at, source_url')
      .in('shop_id', shopIds)
      .eq('status', 'published')

    if (error) throw error

    const byKey = new Map<string, EventRow[]>()
    for (const row of (events ?? []) as EventRow[]) {
      const titleKey = normalizeSiblingEventTitleKey(row.title)
      if (!titleKey) continue
      const groupKey = `${titleKey}\t${row.starts_at}`
      const list = byKey.get(groupKey) ?? []
      list.push(row)
      byKey.set(groupKey, list)
    }

    for (const [groupKey, groupEvents] of byKey) {
      const shopIdsInGroup = new Set(groupEvents.map((event) => event.shop_id))
      if (shopIdsInGroup.size < 2) continue
      const [titleKey, startsAt] = groupKey.split('\t')
      duplicateEventCount += groupEvents.length - 1
      duplicateGroups.push({
        host,
        titleKey,
        startsAt,
        events: groupEvents,
        shops: hostShops,
        sourceShopId,
      })
    }
  }

  console.log(
    JSON.stringify(
      {
        apply,
        duplicateGroups: duplicateGroups.length,
        eventsToHide: duplicateEventCount,
        sample: duplicateGroups.slice(0, 5).map((group) => ({
          host: group.host,
          title: group.titleKey,
          starts_at: group.startsAt,
          shop_ids: [...new Set(group.events.map((event) => event.shop_id))],
        })),
      },
      null,
      2,
    ),
  )

  if (!apply) {
    console.log('Dry run only. Re-run with --apply to set duplicate rows to status=hidden.')
    return
  }

  let hidden = 0
  for (const group of duplicateGroups) {
    const { hideIds } = chooseKeeper(group)
    if (hideIds.length === 0) continue
    const { error } = await supabase
      .from('shop_events')
      .update({ status: 'hidden' })
      .in('id', hideIds)
    if (error) throw error
    hidden += hideIds.length
  }

  console.log(JSON.stringify({ hidden }, null, 2))
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
