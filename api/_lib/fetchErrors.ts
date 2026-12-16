/** Shared fetch failure reasons for sync, discovery, and event reader. */

export const FETCH_FAILURE_REASONS = [
  'blocked_url',
  'robots_disallowed',
  'timeout',
  'rate_limited',
  'dns_not_found',
  'tls_error',
  'connection_reset',
  'not_html',
  'too_large',
  'fetch_failed',
  'not_supported',
] as const

export type FetchFailureReason = (typeof FETCH_FAILURE_REASONS)[number] | `http_${number}`

const STATIC_REASONS = new Set<string>(FETCH_FAILURE_REASONS)

export function formatFetchErrorNote(httpStatus: number | null, reason: string, causeCode?: string): string {
  const parts: string[] = []
  if (httpStatus != null) parts.push(`http_status=${httpStatus}`)
  if (causeCode) parts.push(`cause=${causeCode}`)
  parts.push(`reason=${reason}`)
  return parts.join('; ')
}

export function httpFailureReason(status: number): string {
  return `http_${status}`
}

export function parseHttpStatusFromReason(reason: string): number | null {
  const match = reason.match(/^http_(\d{3})$/)
  if (!match) return null
  return Number.parseInt(match[1], 10)
}

export function isFetchFailureReason(value: string): boolean {
  if (STATIC_REASONS.has(value)) return true
  return /^http_\d{3}$/.test(value)
}

export function normalizeFetchReason(reason: string): string {
  if (reason === 'not_supported') return 'not_html'
  return reason
}

function errorChain(err: unknown): Error[] {
  const chain: Error[] = []
  let current: unknown = err
  while (current instanceof Error) {
    chain.push(current)
    current = current.cause
  }
  return chain
}

function primaryCauseCode(err: unknown): string | undefined {
  for (const entry of errorChain(err)) {
    const code = (entry as NodeJS.ErrnoException).code?.trim()
    if (code) return code
  }
  return undefined
}

function reasonFromCauseCode(code: string): string | null {
  const upper = code.toUpperCase()
  if (
    upper.startsWith('UND_ERR_CONNECT_TIMEOUT') ||
    upper.startsWith('UND_ERR_HEADERS_TIMEOUT') ||
    upper.startsWith('UND_ERR_BODY_TIMEOUT') ||
    upper === 'ETIMEDOUT' ||
    upper === 'ABORT_ERR'
  ) {
    return 'timeout'
  }
  if (upper === 'ECONNRESET' || upper.startsWith('UND_ERR_SOCKET') || upper === 'EPIPE') {
    return 'connection_reset'
  }
  if (upper === 'ENOTFOUND' || upper === 'EAI_AGAIN') {
    return 'dns_not_found'
  }
  if (
    upper.includes('CERT') ||
    upper.includes('TLS') ||
    upper.includes('SSL') ||
    upper === 'UNABLE_TO_VERIFY_LEAF_SIGNATURE' ||
    upper === 'ERR_TLS_CERT_ALTNAME_INVALID'
  ) {
    return 'tls_error'
  }
  return null
}

export function classifyNetworkError(err: unknown): string {
  if (err instanceof Error && isFetchFailureReason(err.message)) {
    return normalizeFetchReason(err.message)
  }

  for (const entry of errorChain(err)) {
    const code = (entry as NodeJS.ErrnoException).code
    const fromCode = code ? reasonFromCauseCode(code) : null
    if (fromCode) return fromCode
  }

  if (err instanceof Error) {
    if (err.name === 'AbortError') return 'timeout'

    const text = errorChain(err)
      .map((entry) => entry.message)
      .join(' ')
      .toLowerCase()
    if (text.includes('tls') || text.includes('ssl') || text.includes('cert')) {
      return 'tls_error'
    }
    if (text.includes('econnreset') || text.includes('socket hang up')) {
      return 'connection_reset'
    }
    if (text.includes('enotfound') || text.includes('getaddrinfo')) {
      return 'dns_not_found'
    }
  }

  return 'fetch_failed'
}

export function resolveFetchFailure(err: unknown): { reason: string; note: string; causeCode?: string } {
  if (err instanceof Error && isFetchFailureReason(err.message)) {
    const reason = normalizeFetchReason(err.message)
    return {
      reason,
      note: formatFetchErrorNote(parseHttpStatusFromReason(reason), reason),
      causeCode: primaryCauseCode(err),
    }
  }

  const causeCode = primaryCauseCode(err)
  const reason = classifyNetworkError(err)
  return {
    reason,
    note: formatFetchErrorNote(parseHttpStatusFromReason(reason), reason, causeCode),
    causeCode,
  }
}
