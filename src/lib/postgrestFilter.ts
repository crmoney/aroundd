const FILTER_TEXT_MAX = 100

/** Strip PostgREST filter syntax characters from user-provided search text. */
export function sanitizeUserFilterText(raw: string): string {
  return raw
    .trim()
    .slice(0, FILTER_TEXT_MAX)
    .replace(/[,()*%\\"'"]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Escape `%` and `_` for PostgreSQL ILIKE patterns. */
export function escapeIlikePattern(term: string): string {
  return term.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_')
}

export function buildIlikePattern(term: string): string {
  const sanitized = sanitizeUserFilterText(term)
  if (!sanitized) return '%'
  return `%${escapeIlikePattern(sanitized)}%`
}

/** Double-quote a value for PostgREST `.or()` filter strings. */
export function quotePostgrestFilterValue(value: string): string {
  return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`
}

export function buildOrIlikeFilter(columns: string[], term: string): string {
  const pattern = buildIlikePattern(term)
  const quoted = quotePostgrestFilterValue(pattern)
  return columns.map((column) => `${column}.ilike.${quoted}`).join(',')
}

/**
 * Split "Shop Name — City, ST" style queries (em dash) into name vs city parts.
 */
export function parseShopSearchInput(raw: string): {
  nameTerm: string
  cityTerm: string | null
} {
  const trimmed = raw.trim().slice(0, FILTER_TEXT_MAX)
  const parts = trimmed.split(/\s+—\s+/)
  if (parts.length >= 2) {
    const nameTerm = sanitizeUserFilterText(parts[0] ?? '')
    const cityTerm = sanitizeUserFilterText(parts.slice(1).join(' — '))
    return {
      nameTerm,
      cityTerm: cityTerm || null,
    }
  }

  const nameTerm = sanitizeUserFilterText(trimmed)
  return { nameTerm, cityTerm: null }
}

export function hasShopSearchTerms(input: ReturnType<typeof parseShopSearchInput>): boolean {
  return Boolean(input.nameTerm || input.cityTerm)
}
