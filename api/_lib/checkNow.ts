import type { VercelRequest, VercelResponse } from '@vercel/node'
import { getBearerToken, requireModerationAdmin } from './adminAuth.js'
import { friendlySourceStatus, isHealthySourceStatus } from './sourceStatus.js'

/**
 * Must match "maxDuration" for the check-now functions in vercel.json. 60s is accepted on
 * every Vercel plan; raise both together if the plan allows longer functions.
 */
export const CHECK_NOW_MAX_DURATION_MS = 60_000

/** Reads and saves stop here, leaving room to record the result and respond. */
export const CHECK_NOW_SYNC_BUDGET_MS = CHECK_NOW_MAX_DURATION_MS - 18_000

/** Hard stop: answer with a timeout even if the sync is still running. */
export const CHECK_NOW_HARD_STOP_MS = CHECK_NOW_MAX_DURATION_MS - 8_000

export type CheckOutcome = {
  ok: boolean
  status: string
  message: string
  detail: string | null
}

export function checkOutcome(status: string, detail: string | null): CheckOutcome {
  return {
    ok: isHealthySourceStatus(status),
    status,
    message: friendlySourceStatus(status),
    detail,
  }
}

export class CheckTimeoutError extends Error {
  constructor() {
    super('timeout')
    this.name = 'CheckTimeoutError'
  }
}

/** Resolves with the work's result, or rejects with CheckTimeoutError after `ms`. */
export async function withHardStop<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const stop = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new CheckTimeoutError()), ms)
  })
  try {
    return await Promise.race([work, stop])
  } finally {
    clearTimeout(timer)
    work.catch(() => {})
  }
}

export function readSourceId(req: VercelRequest): string | null {
  let body: unknown = req.body
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body)
    } catch {
      return null
    }
  }
  if (!body || typeof body !== 'object') return null
  const value = (body as { sourceId?: unknown }).sourceId
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

/** Method, admin and body checks shared by the check-now endpoints. Returns the source id or null after responding. */
export async function authorizeCheckNow(req: VercelRequest, res: VercelResponse): Promise<string | null> {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    res.status(405).json({ error: 'method_not_allowed', message: 'Use POST.' })
    return null
  }
  const token = getBearerToken(req)
  if (!token || !(await requireModerationAdmin(token))) {
    res
      .status(token ? 403 : 401)
      .json({ error: token ? 'forbidden' : 'unauthorized', message: 'Sign in again with the admin account.' })
    return null
  }
  const sourceId = readSourceId(req)
  if (!sourceId) {
    res.status(400).json({ error: 'invalid_request', message: 'Missing sourceId.' })
    return null
  }
  return sourceId
}
