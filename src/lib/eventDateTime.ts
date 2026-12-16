import { fromZonedTime, toZonedTime } from 'date-fns-tz'
import { format } from 'date-fns'

export function zonedLocalPartsToUtcIso(
  date: string,
  time: string,
  timeZone: string,
): string {
  const local = `${date}T${time}:00`
  return fromZonedTime(local, timeZone).toISOString()
}

export function utcIsoToZonedParts(
  iso: string,
  timeZone: string,
): { date: string; time: string } {
  const zoned = toZonedTime(new Date(iso), timeZone)
  return {
    date: format(zoned, 'yyyy-MM-dd'),
    time: format(zoned, 'HH:mm'),
  }
}

export function isAllDayEvent(
  startsAt: string,
  endsAt: string | null,
  timeZone: string,
): boolean {
  const { date, time } = utcIsoToZonedParts(startsAt, timeZone)
  if (time !== '00:00') return false
  if (!endsAt) return true
  const endParts = utcIsoToZonedParts(endsAt, timeZone)
  if (endParts.date !== date) return false
  return endParts.time === '00:00' || endParts.time === '23:59'
}

export function formatEventListTime(
  startsAt: string,
  endsAt: string | null,
  timeZone: string,
): string {
  if (isAllDayEvent(startsAt, endsAt, timeZone)) return 'All day'
  return new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    timeZone,
  }).format(new Date(startsAt))
}

export function formatEventCardDateTime(iso: string, timeZone: string): string {
  const date = new Date(iso)
  const datePart = new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone,
  }).format(date)
  const timePart = new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    timeZone,
  }).format(date)
  return `${datePart} · ${timePart}`
}

export function formatEventDayHeading(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    timeZone,
  }).format(new Date(iso))
}

export function formatEventDetailDateTime(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone,
  }).format(new Date(iso))
}

export function formatEventDetailTime(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    timeZone,
  }).format(new Date(iso))
}

export function formatEventDetailDateTimeRange(
  startsAt: string,
  endsAt: string | null,
  timeZone: string,
): string {
  const start = formatEventDetailDateTime(startsAt, timeZone)
  if (!endsAt) return start
  const sameDay = eventDayKey(startsAt, timeZone) === eventDayKey(endsAt, timeZone)
  const endPart = sameDay
    ? formatEventDetailTime(endsAt, timeZone)
    : formatEventDetailDateTime(endsAt, timeZone)
  return `${start} – ${endPart}`
}

export function formatEventSeoShortDate(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone,
  }).format(new Date(iso))
}

export function eventStubParts(iso: string, timeZone: string): {
  month: string
  day: string
  weekday: string
} {
  const date = new Date(iso)
  return {
    month: new Intl.DateTimeFormat('en-US', { month: 'short', timeZone })
      .format(date)
      .toUpperCase(),
    day: new Intl.DateTimeFormat('en-US', { day: 'numeric', timeZone }).format(date),
    weekday: new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone }).format(date),
  }
}

export function eventDayKey(iso: string, timeZone: string): string {
  const zoned = toZonedTime(new Date(iso), timeZone)
  return format(zoned, 'yyyy-MM-dd')
}

const DEFAULT_EVENT_DURATION_MS = 2 * 60 * 60 * 1000

/** When `ends_at` is missing, treat the event as ending 2 hours after start. */
export function eventEffectiveEndMs(startsAt: string, endsAt: string | null): number {
  if (endsAt) return new Date(endsAt).getTime()
  return new Date(startsAt).getTime() + DEFAULT_EVENT_DURATION_MS
}

export function isEventPast(startsAt: string, endsAt: string | null): boolean {
  return eventEffectiveEndMs(startsAt, endsAt) < Date.now()
}

/** Lower bound for listing queries; rows are still filtered with {@link isEventPast}. */
export function eventListCutoffIso(): string {
  return new Date(Date.now() - DEFAULT_EVENT_DURATION_MS).toISOString()
}
