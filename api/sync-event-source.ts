import type { VercelRequest, VercelResponse } from '@vercel/node'
import { getBearerToken, requireModerationAdmin } from './_lib/adminAuth.js'
import { getServiceSupabase } from './_lib/supabaseAdmin.js'
import { runEventSync, shortSyncError } from './_lib/eventSync.js'

function parseBody(req: VercelRequest): { sourceId?: string } | null {
  if (!req.body) return null
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body) as { sourceId?: string }
    } catch {
      return null
    }
  }
  if (typeof req.body === 'object') {
    return req.body as { sourceId?: string }
  }
  return null
}

async function markSourceFetchFailed(sourceId: string, detail: string): Promise<void> {
  try {
    const supabase = getServiceSupabase()
    const { data: source } = await supabase
      .from('shop_event_sources')
      .select('consecutive_failures')
      .eq('id', sourceId)
      .maybeSingle()

    await supabase
      .from('shop_event_sources')
      .update({
        last_checked_at: new Date().toISOString(),
        last_status: 'fetch_failed',
        last_error: detail.slice(0, 500),
        consecutive_failures: (source?.consecutive_failures ?? 0) + 1,
      })
      .eq('id', sourceId)
  } catch (updateError) {
    console.error('Failed to update shop_event_sources after sync error:', updateError)
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ error: 'method_not_allowed' })
  }

  const token = getBearerToken(req)
  if (!token || !(await requireModerationAdmin(token))) {
    return res.status(token ? 403 : 401).json({ error: token ? 'forbidden' : 'unauthorized' })
  }

  const body = parseBody(req)
  const sourceId = body?.sourceId?.trim()
  if (!sourceId) {
    return res.status(400).json({ error: 'invalid_request' })
  }

  try {
    const supabase = getServiceSupabase()
    const summary = await runEventSync(supabase, { sourceIds: [sourceId], deadlineMs: 45_000 })
    const sourceResult = summary.sourceResults[0]

    if (
      sourceResult &&
      sourceResult.status !== 'ok' &&
      sourceResult.status !== 'no_events_found'
    ) {
      const detail = sourceResult.error ?? sourceResult.status
      return res.status(500).json({ error: 'sync_failed', detail })
    }

    return res.status(200).json(summary)
  } catch (error) {
    console.error('Single source sync failed:', error)
    const detail = shortSyncError(error)
    await markSourceFetchFailed(sourceId, detail)
    return res.status(500).json({ error: 'sync_failed', detail })
  }
}
