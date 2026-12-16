/**
 * One-time: clear people[] on auto-synced events so the next sync refills from structured sources only.
 * Manual / admin-entered events (source != auto) are unchanged.
 *
 * Usage: npx tsx scripts/clear-auto-event-people.ts
 */
import 'dotenv/config'
import { getServiceSupabase } from '../api/_lib/supabaseAdmin.js'

async function main() {
  const supabase = getServiceSupabase()

  const { count, error: countError } = await supabase
    .from('shop_events')
    .select('id', { count: 'exact', head: true })
    .eq('source', 'auto')
    .not('people', 'eq', '{}')

  if (countError) {
    console.error('Failed to count auto events with people:', countError.message)
    process.exitCode = 1
    return
  }

  const toClear = count ?? 0
  if (toClear === 0) {
    console.log('No auto-imported events with non-empty people[] — nothing to do.')
    return
  }

  const { error: updateError } = await supabase
    .from('shop_events')
    .update({ people: [] })
    .eq('source', 'auto')

  if (updateError) {
    console.error('Failed to clear people on auto events:', updateError.message)
    process.exitCode = 1
    return
  }

  console.log(`Cleared people[] on ${toClear} auto-imported event(s). Run event sync to refill from source data.`)
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err)
  process.exitCode = 1
})
