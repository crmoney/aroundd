import 'dotenv/config'
import { getServiceSupabase } from '../api/_lib/supabaseAdmin.js'

const s = getServiceSupabase()
const { data: shops } = await s.from('shops').select('id, name').ilike('name', '%Books Are Magic%')
console.log('shops', shops)
const shopIds = (shops ?? []).map((s) => s.id)
const { data } = await s
  .from('shop_events')
  .select('title, event_url, external_id')
  .in('shop_id', shopIds)
  .eq('source', 'auto')
  .limit(5)
console.log(data)
