/** Join Google's weekday lines into a plain-text hours field for storage. */
export function formatHoursForStorage(
  weekdayDescriptions: string[] | null | undefined,
): string | null {
  if (!weekdayDescriptions?.length) return null
  return weekdayDescriptions.join('\n')
}

/**
 * Normalize hours from the database for display.
 * Handles plain text, legacy JSON-array strings, and accidental array values.
 */
export function normalizeShopHours(hours: unknown): string | null {
  if (hours == null) return null

  if (typeof hours === 'string') {
    const trimmed = hours.trim()
    if (!trimmed) return null

    if (trimmed.startsWith('[')) {
      try {
        const parsed: unknown = JSON.parse(trimmed)
        if (Array.isArray(parsed)) {
          return parsed.map(String).join('\n')
        }
      } catch {
        // Fall through and render the raw string.
      }
    }

    return trimmed
  }

  if (Array.isArray(hours)) {
    return hours.map(String).join('\n')
  }

  return String(hours)
}

export function shopHoursLines(hours: unknown): string[] {
  const normalized = normalizeShopHours(hours)
  if (!normalized) return []
  return normalized.split('\n').filter(Boolean)
}

const WEEKDAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const

export type TodayHoursSummary = {
  isOpen: boolean
  timeRange: string | null
}

export function getTodayHoursSummary(lines: string[]): TodayHoursSummary | null {
  if (!lines.length) return null

  const todayName = WEEKDAY_NAMES[new Date().getDay()]
  const todayLine =
    lines.find((line) => line.toLowerCase().startsWith(todayName.toLowerCase())) ?? null

  if (!todayLine) return null

  const hoursPart = todayLine.replace(/^[^:]+:\s*/, '').trim()
  if (!hoursPart || /^closed$/i.test(hoursPart)) {
    return { isOpen: false, timeRange: null }
  }

  return { isOpen: true, timeRange: hoursPart }
}

export function formatTodayHoursSummary(summary: TodayHoursSummary): string {
  if (!summary.isOpen) return 'Closed today'
  return summary.timeRange ? `Open today · ${summary.timeRange}` : 'Open today'
}
