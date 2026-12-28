import type { VercelRequest, VercelResponse } from '@vercel/node'
import { getServiceSupabase } from './_lib/supabaseAdmin.js'
import { runEventSync, shortSyncError } from './_lib/eventSync.js'
import {
  authorizeCheckNow,
  CHECK_NOW_HARD_STOP_MS,
  CHECK_NOW_SYNC_BUDGET_MS,
  CheckTimeoutError,
  checkOutcome,
  withHardStop,
} from './_lib/checkNow.js'

const TIMEOUT_NOTE = 'Check stopped at the time limit'

export default async function handler(req: VercelRequest, res: VercelResponse) {
  let sourceId: string | null = null
  try {
    sourceId = await authorizeCheckNow(req, res)
    if (!sourceId) return

    const supabase = getServiceSupabase()
    const summary = await withHardStop(
      runEventSync(supabase, {
        sourceIds: [sourceId],
        deadlineMs: CHECK_NOW_SYNC_BUDGET_MS,
        stopReadsAtDeadline: true,
      }),
      CHECK_NOW_HARD_STOP_MS,
    )
    const sourceResult = summary.sourceResults[0]
    if (!sourceResult) {
      return res.status(404).json({ error: 'not_found', message: 'Source not found or turned off.' })
    }
    return res.status(200).json({ check: checkOutcome(sourceResult.status, sourceResult.error), summary })
  } catch (error) {
    if (error instanceof CheckTimeoutError && sourceId) {
      await recordTimeout(sourceId)
      return res.status(200).json({ check: checkOutcome('timeout', TIMEOUT_NOTE), summary: null })
    }
    console.error('Single source sync failed:', { sourceId, error: shortSyncError(error) })
    if (res.headersSent) return
    return res.status(500).json({
      error: 'internal_error',
      message: 'Something went wrong on our side. Try again later.',
      detail: shortSyncError(error),
    })
  }
}

async function recordTimeout(sourceId: string): Promise<void> {
  try {
    const { error } = await getServiceSupabase()
      .from('shop_event_sources')
      .update({ last_checked_at: new Date().toISOString(), last_status: 'timeout', last_error: TIMEOUT_NOTE })
      .eq('id', sourceId)
    if (error) console.error('Failed to record source timeout:', { sourceId, error: error.message })
  } catch (error) {
    console.error('Failed to record source timeout:', { sourceId, error: shortSyncError(error) })
  }
}
