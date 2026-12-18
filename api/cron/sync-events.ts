import type { VercelRequest, VercelResponse } from '@vercel/node'
import { getServiceSupabase } from '../_lib/supabaseAdmin.js'
import { runEventSync, shortSyncError } from '../_lib/eventSync.js'
import { runNewsSync } from '../_lib/newsSync.js'
import { sendSyncReportEmail } from '../_lib/syncReport.js'

/**
 * Manual/backup trigger. The nightly run is .github/workflows/event-sync.yml, which has a much
 * larger time budget; this endpoint only gets through what fits in one function call.
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  const secret = process.env.CRON_SECRET?.trim()
  const auth = req.headers.authorization
  if (!secret || auth !== `Bearer ${secret}`) {
    return res.status(401).json({ error: 'unauthorized' })
  }

  try {
    const supabase = getServiceSupabase()
    const events = await runEventSync(supabase, { deadlineMs: 35_000, parallelSources: 4 })
    const news = await runNewsSync(supabase, { deadlineMs: 15_000, maxAiCalls: 20 })
    await sendSyncReportEmail(events, news)
    return res.status(200).json({ events, news })
  } catch (error) {
    console.error('Sync cron failed:', shortSyncError(error))
    return res.status(500).json({ error: 'sync_failed' })
  }
}
