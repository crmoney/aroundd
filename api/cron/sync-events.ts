import type { VercelRequest, VercelResponse } from '@vercel/node'
import { getServiceSupabase } from '../_lib/supabaseAdmin.js'
import { runEventSync, sendSyncSummaryEmail } from '../_lib/eventSync.js'

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const secret = process.env.CRON_SECRET?.trim()
  const auth = req.headers.authorization
  if (!secret || auth !== `Bearer ${secret}`) {
    return res.status(401).json({ error: 'unauthorized' })
  }

  try {
    const supabase = getServiceSupabase()
    const summary = await runEventSync(supabase, { deadlineMs: 45_000 })
    await sendSyncSummaryEmail(summary)
    return res.status(200).json(summary)
  } catch (error) {
    console.error('Event sync cron failed:', error)
    return res.status(500).json({ error: 'sync_failed' })
  }
}
