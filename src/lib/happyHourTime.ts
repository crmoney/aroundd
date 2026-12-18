import { toZonedTime } from 'date-fns-tz'

const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const

export const HAPPY_HOUR_DAYS = [0, 1, 2, 3, 4, 5, 6] as const

function toMinutes(value: string): number {
  const [hours, minutes] = value.split(':').map((part) => Number.parseInt(part, 10))
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return 0
  return hours * 60 + minutes
}

function parseClock(value: string): { hour: number; minute: number; period: 'AM' | 'PM' } {
  const [hoursPart, minutesPart] = value.split(':')
  const hours = Number.parseInt(hoursPart ?? '', 10)
  const minutes = Number.parseInt(minutesPart ?? '', 10)
  const hour24 = Number.isFinite(hours) ? hours : 0
  const minute = Number.isFinite(minutes) ? minutes : 0
  return {
    hour: hour24 % 12 || 12,
    minute,
    period: hour24 >= 12 ? 'PM' : 'AM',
  }
}

function formatCompactClock(value: string, includePeriod: boolean): string {
  const clock = parseClock(value)
  const minutePart = clock.minute === 0 ? '' : `:${String(clock.minute).padStart(2, '0')}`
  const time = `${clock.hour}${minutePart}`
  return includePeriod ? `${time} ${clock.period}` : time
}

export function formatClock(value: string): string {
  return formatCompactClock(value, true)
}

export function formatTimeRange(start: string, end: string): string {
  const startClock = parseClock(start)
  const endClock = parseClock(end)
  if (startClock.period === endClock.period) {
    return `${formatCompactClock(start, false)}–${formatCompactClock(end, true)}`
  }
  return `${formatCompactClock(start, true)}–${formatCompactClock(end, true)}`
}

function sameDays(days: number[], expected: number[]): boolean {
  return days.length === expected.length && expected.every((day, index) => days[index] === day)
}

export function formatDayList(days: number[]): string {
  const unique = [...new Set(days.filter((day) => day >= 0 && day <= 6))].sort((a, b) => a - b)
  if (unique.length === 0) return ''
  if (unique.length === 7) return 'Every day'
  if (sameDays(unique, [1, 2, 3, 4, 5])) return 'Weekdays'
  if (sameDays(unique, [0, 6])) return 'Weekends'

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
  const timePart = formatTimeRange(start, end)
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
