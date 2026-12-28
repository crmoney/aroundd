/**
 * One-time cleanup: convert HTML in saved events (title, description, venue_name,
 * venue_address) to plain text.
 *
 *   npx tsx scripts/clean-event-text.ts           # dry run: counts and samples only
 *   npx tsx scripts/clean-event-text.ts --apply   # write the changes
 *
 * Needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.
 */
import 'dotenv/config'
import { runEventTextCleanup } from '../api/_lib/eventTextCleanup.js'
import { getServiceSupabase } from '../api/_lib/supabaseAdmin.js'

const apply = process.argv.includes('--apply')

const summary = await runEventTextCleanup(getServiceSupabase(), {
  apply,
  log: (line) => console.log(line),
})

for (const sample of summary.samples) {
  console.log(JSON.stringify(sample))
}
console.log(
  apply
    ? `Done. Scanned ${summary.scanned}, cleaned ${summary.updated}, failed ${summary.failed}.`
    : `Dry run. Scanned ${summary.scanned}, ${summary.changed} would change. Re-run with --apply to save.`,
)
if (summary.failed > 0) process.exitCode = 1
