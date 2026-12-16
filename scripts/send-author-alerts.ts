import 'dotenv/config'
import { runAuthorAlerts } from '../api/_lib/sendAuthorAlerts.js'
import { getServiceSupabase } from '../api/_lib/supabaseAdmin.js'

function siteUrl(): string {
  return (
    process.env.SITE_URL?.trim() ||
    process.env.VITE_SITE_URL?.trim() ||
    'https://attyc.co'
  ).replace(/\/+$/, '')
}

async function main() {
  const resendApiKey = process.env.RESEND_API_KEY?.trim()
  const alertsSecret = process.env.ALERTS_SECRET?.trim()
  if (!resendApiKey) {
    console.log('Author alerts skipped (no RESEND_API_KEY)')
    return
  }
  if (!alertsSecret) {
    console.error('Author alerts failed: missing ALERTS_SECRET')
    process.exitCode = 1
    return
  }

  const supabase = getServiceSupabase()
  const summary = await runAuthorAlerts({
    supabase,
    resendApiKey,
    siteUrl: siteUrl(),
    alertsSecret,
  })

  console.log(
    JSON.stringify({
      usersConsidered: summary.usersConsidered,
      usersWithFollows: summary.usersWithFollows,
      followRows: summary.followRows,
      matchedEvents: summary.matchedEvents,
      emailsSent: summary.emailsSent,
      eventsNotified: summary.eventsNotified,
      skippedNoEmail: summary.skippedNoEmail,
      skippedNoFollows: summary.skippedNoFollows,
      errors: summary.errors,
    }),
  )

  if (summary.errors > 0) {
    process.exitCode = 1
  }
}

main().catch((err) => {
  console.error('Author alerts run failed:', err instanceof Error ? err.message : err)
  process.exitCode = 1
})
