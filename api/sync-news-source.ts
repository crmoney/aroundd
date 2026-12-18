import type { VercelRequest, VercelResponse } from '@vercel/node'
import { getBearerToken, requireModerationAdmin } from './_lib/adminAuth.js'
import { getServiceSupabase } from './_lib/supabaseAdmin.js'
import { runNewsSync } from './_lib/newsSync.js'
import { shortSyncError } from './_lib/eventSync.js'

/** A single "Check now" stays well inside the function time limit. */
const CHECK_NOW_MAX_AI_CALLS = 25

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

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ error: 'method_not_allowed' })
  }

  const token = getBearerToken(req)
  if (!token || !(await requireModerationAdmin(token))) {
    return res.status(token ? 403 : 401).json({ error: token ? 'forbidden' : 'unauthorized' })
  }

  const sourceId = parseBody(req)?.sourceId?.trim()
  if (!sourceId) {
    return res.status(400).json({ error: 'invalid_request' })
  }

  try {
    const supabase = getServiceSupabase()
    const summary = await runNewsSync(supabase, {
      sourceIds: [sourceId],
      deadlineMs: 50_000,
      maxAiCalls: CHECK_NOW_MAX_AI_CALLS,
    })
    const sourceResult = summary.sourceResults[0]
    if (!sourceResult) {
      return res.status(404).json({ error: 'not_found', detail: 'Feed not found or turned off' })
    }
    if (sourceResult.status !== 'ok' && sourceResult.status !== 'no_items_found') {
      return res.status(502).json({ error: 'sync_failed', detail: sourceResult.error ?? sourceResult.status })
    }
    return res.status(200).json(summary)
  } catch (error) {
    console.error('Single news feed sync failed:', { sourceId, error: shortSyncError(error) })
    return res.status(500).json({ error: 'sync_failed', detail: shortSyncError(error) })
  }
}
