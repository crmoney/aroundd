import type { ShopType } from '../types/database'

export const STAMP_INK_COLORS = [
  '#09637E',
  '#B0532E',
  '#1D2B30',
  '#8C5A2B',
  '#2F6B4F',
] as const

export type StampShopType = 'bookstore' | 'record_store' | 'books_records'

export type IsoDateParts = {
  year: number
  month: number
  day: number
}

export function resolveStampShopType(shopType: ShopType): StampShopType {
  if (shopType === 'record_store') return 'record_store'
  if (shopType === 'books_records') return 'books_records'
  return 'bookstore'
}

function hashString(value: string): number {
  let hash = 0
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) | 0
  }
  return Math.abs(hash)
}

export function stampInkColor(shopId: string): string {
  return STAMP_INK_COLORS[hashString(shopId) % STAMP_INK_COLORS.length]
}

export function stampRotationDegrees(shopId: string): number {
  return -9 + (hashString(`${shopId}:rotation`) % 19)
}

export function parseIsoDate(value: string): IsoDateParts {
  const [year, month, day] = value.split('-').map(Number)
  return { year, month, day }
}

export function localDateFromIso(value: string): Date {
  const { year, month, day } = parseIsoDate(value)
  return new Date(year, month - 1, day)
}

export function todayIsoDate(): string {
  return new Date().toLocaleDateString('en-CA')
}

export function formatStampDate(value: string): string {
  return localDateFromIso(value).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

export function formatVisitSheetMeta(
  city: string | null | undefined,
  visitedOn: string,
): string {
  const cityLabel = city?.trim() || 'Unknown city'
  const dateLabel = localDateFromIso(visitedOn).toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  })
  return `${cityLabel} · ${dateLabel}`
}

export function formatVisitSheetMetaShort(
  city: string | null | undefined,
  visitedOn: string,
): string {
  const cityLabel = city?.trim() || 'Unknown city'
  const dateLabel = localDateFromIso(visitedOn).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
  return `${cityLabel} · ${dateLabel}`
}

export function formatVisitPhotoCaption(visitedOn: string): string {
  return localDateFromIso(visitedOn)
    .toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
    .toLowerCase()
}

export function formatVisitVibesLine(vibes: string[]): string {
  return vibes.join(' · ')
}

export function formatStampDateLines(value: string): { monthDay: string; year: string } {
  const date = localDateFromIso(value)
  return {
    monthDay: date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
    year: date.getFullYear().toString(),
  }
}

export function formatPassportMonthYear(value: string): string {
  return localDateFromIso(value).toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
  })
}

export function stampNameFontSize(name: string): number {
  const characters = Math.max(name.trim().length, 1)
  const size = 215 / (characters * 0.78)
  return Math.max(8.5, Math.min(15.5, size))
}

export function stampCityFontSize(city: string): number {
  const characters = Math.max(city.trim().length, 1)
  const size = 215 / (characters * 0.78)
  return Math.max(8.5, Math.min(11.5, size))
}

export function splitStampNameLines(name: string, maxLineLength = 22): [string] | [string, string] {
  const trimmed = name.trim()
  if (trimmed.length <= maxLineLength) return [trimmed]

  const words = trimmed.split(/\s+/)
  let first = ''
  let second = ''

  for (const word of words) {
    const candidate = first ? `${first} ${word}` : word
    if (candidate.length <= maxLineLength || !first) {
      first = candidate
    } else {
      second = second ? `${second} ${word}` : word
    }
  }

  if (!second) {
    const midpoint = Math.ceil(trimmed.length / 2)
    return [trimmed.slice(0, midpoint), trimmed.slice(midpoint)]
  }

  return [first, second]
}

export function buildStampAriaLabel(shopName: string, city: string, date?: string): string {
  const location = city.trim() || 'Unknown city'
  if (date) {
    return `${shopName} stamp, ${location}, ${formatStampDate(date)}`
  }
  return `${shopName} stamp, ${location}`
}

export function formatPassportNumber(userId: string): string {
  const code = hashString(userId).toString().padStart(6, '0').slice(0, 6)
  return `No. ${code}`
}

export function pluralizeStat(count: number, singular: string, plural = `${singular}s`): string {
  return count === 1 ? `1 ${singular}` : `${count} ${plural}`
}
