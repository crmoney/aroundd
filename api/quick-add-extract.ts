import type { VercelRequest, VercelResponse } from '@vercel/node'
import { getBearerToken, getModerationAdmin } from './_lib/adminAuth.js'
import { takeAdminRateLimit } from './_lib/adminRateLimit.js'
import { extractQuickAdd, QuickAddError } from './_lib/quickAddExtract.js'

type ExtractBody = {
  townName?: string
  timeZone?: string
  mode?: 'link' | 'text' | 'image'
  url?: string
  text?: string
  image?: { mediaType?: string; data?: string }
}

function parseBody(req: VercelRequest): ExtractBody | null {
  if (!req.body) return null
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body) as ExtractBody
    } catch {
      return null
    }
  }
  if (typeof req.body === 'object') return req.body as ExtractBody
  return null
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ error: 'method_not_allowed', message: 'Use POST.' })
  }

  const token = getBearerToken(req)
  if (!token) {
    return res.status(401).json({ error: 'unauthorized', message: 'Sign in again to use Quick add.' })
  }

  const admin = await getModerationAdmin(token)
  if (!admin) {
    return res.status(403).json({ error: 'forbidden', message: 'You do not have permission to use Quick add.' })
  }

  const limit = takeAdminRateLimit(admin.id)
  if (!limit.ok) {
    res.setHeader('Retry-After', String(limit.retryAfterSeconds))
    return res.status(429).json({
      error: 'rate_limited',
      message: 'Quick add is limited to 60 reads an hour. Try again later.',
    })
  }

  const body = parseBody(req)
  if (!body?.mode || !body.townName?.trim()) {
    return res.status(400).json({ error: 'bad_request', message: 'Choose a town and something to read.' })
  }

  try {
    const draft = await extractQuickAdd({
      townName: body.townName,
      timeZone: body.timeZone?.trim() || 'America/New_York',
      mode: body.mode,
      url: body.url,
      text: body.text,
      image: body.image,
    })
    return res.status(200).json(draft)
  } catch (err) {
    if (err instanceof QuickAddError) {
      return res.status(err.status).json({ error: err.code, message: err.message })
    }
    return res.status(500).json({ error: 'extract_failed', message: 'Quick add failed. Try again.' })
  }
}
