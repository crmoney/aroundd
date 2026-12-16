import type { VercelRequest, VercelResponse } from '@vercel/node'
import { requireModerationAdmin, getBearerToken } from './_lib/adminAuth.js'
import { mapImportSingleEvent, readEventsFromUrl } from './_lib/eventReader.js'

function parseBody(req: VercelRequest): { url?: string } | null {
  if (!req.body) return null
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body) as { url?: string }
    } catch {
      return null
    }
  }
  if (typeof req.body === 'object') {
    return req.body as { url?: string }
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
    return res.status(token ? 403 : 401).json({ error: token ? 'forbidden' : 'unauthorized', url: '' })
  }

  const body = parseBody(req)
  const rawUrl = body?.url?.trim()
  if (!rawUrl) {
    return res.status(400).json({ error: 'blocked_url', url: '' })
  }

  try {
    const { events, finalUrl, ogTitle } = await readEventsFromUrl(rawUrl, { checkRobots: false })
    const payload = mapImportSingleEvent(events, finalUrl, ogTitle)
    if (payload.no_event_data) {
      return res.status(200).json({ ...payload, error: 'no_event_data' })
    }
    return res.status(200).json(payload)
  } catch (err) {
    const code = err instanceof Error ? err.message : 'fetch_failed'
    const allowed = new Set(['blocked_url', 'timeout', 'not_supported', 'fetch_failed'])
    const error = allowed.has(code) ? code : 'fetch_failed'
    const clientCode = error === 'not_supported' ? 'not_html' : error
    return res.status(400).json({ error: clientCode, url: '' })
  }
}
