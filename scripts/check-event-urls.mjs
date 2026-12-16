import 'dotenv/config'
import { getServiceSupabase } from '../api/_lib/supabaseAdmin.js'

const s = getServiceSupabase()
const { data } = await s
  .from('shop_events')
  .select('title, event_url')
  .eq('source', 'auto')
  .ilike('shop_id', '%')
  .limit(5)

const { data: mcnally } = await s
  .from('shop_events')
  .select('title, event_url, shop:shops(name, website)')
  .eq('source', 'auto')
  .not('event_url', 'is', null)
  .limit(200)

for (const row of mcnally ?? []) {
  const shop = row.shop
  const name = (Array.isArray(shop) ? shop[0] : shop)?.name ?? ''
  if (/mcnally/i.test(name)) {
    console.log(row.title, row.event_url)
  }
}
