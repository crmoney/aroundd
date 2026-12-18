import { toZonedTime } from 'date-fns-tz'

const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const

export const HAPPY_HOUR_DAYS = [0, 1, 2, 3, 4, 5, 6] as const

function toMinutes(value: string): number {
  const [hours, minutes] = value.split(':').map((part) => Number.parseInt(part, 10))
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return 0
  return hours * 60 + minutes
}

export function formatClock(value: string): string {
  const [hours, minutes] = value.split(':').map((part) => Number.parseInt(part, 10))
  const date = new Date(2000, 0, 1, hours || 0, minutes || 0)
  return new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  }).format(date)
}

export function formatDayList(days: number[]): string {
  const unique = [...new Set(days.filter((day) => day >= 0 && day <= 6))].sort((a, b) => a - b)
  if (unique.length === 0) return ''

  const ranges: string[] = []
  let start = unique[0]
  let previous = unique[0]
  for (let index = 1; index <= unique.length; index += 1) {
    const current = unique[index]
    if (current === previous + 1) {
      previous = current
      continue
    }
    ranges.push(
      start === previous ? DAY_LABELS[start] : `${DAY_LABELS[start]}–${DAY_LABELS[previous]}`,
    )
    start = current
    previous = current
  }
  return ranges.join(', ')
}

export function formatHappyHourWindow(days: number[], start: string, end: string): string {
  const dayPart = formatDayList(days)
  const timePart = `${formatClock(start)}–${formatClock(end)}`
  return dayPart ? `${dayPart}, ${timePart}` : timePart
}

export function isHappyHourOnNow(
  days: number[],
  start: string,
  end: string,
  timeZone: string,
  now = new Date(),
): boolean {
  const zoned = toZonedTime(now, timeZone)
  const weekday = zoned.getDay()
  const minutes = zoned.getHours() * 60 + zoned.getMinutes()
  const startMin = toMinutes(start)
  const endMin = toMinutes(end)
  const daySet = new Set(days)

  if (endMin >= startMin) {
    return daySet.has(weekday) && minutes >= startMin && minutes <= endMin
  }

  const previousDay = (weekday + 6) % 7
  if (daySet.has(weekday) && minutes >= startMin) return true
  if (daySet.has(previousDay) && minutes <= endMin) return true
  return false
}

export function timeInputValue(value: string | null | undefined): string {
  if (!value) return ''
  return value.slice(0, 5)
}
