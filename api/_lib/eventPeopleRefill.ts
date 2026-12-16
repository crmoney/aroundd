import type { SupabaseClient } from '@supabase/supabase-js'
import { fetchStructuredPerformersForEventUrl } from './eventPeopleFetch.js'
import { timezoneFromShopState } from './eventNormalize.js'
import type { BookmanagerStoreConfig } from './bookmanager.js'
import { RobotsCache } from './eventReader.js'

const MAX_REFILL_ATTEMPTS_PER_SOURCE = 3
const REFILL_COOLDOWN_DAYS = 7
const DETAIL_BUDGET_MS = 30_000

export type PeopleRefillResult = {
  attempts: number
  filled: number
  warnings: number
}

function eventListCutoffIso(): string {
  return new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString()
}

function refillCooldownIso(): string {
  const d = new Date()
  d.setDate(d.getDate() - REFILL_COOLDOWN_DAYS)
  return d.toISOString()
}

function isEmptyPeople(people: unknown): boolean {
  if (!Array.isArray(people) || people.length === 0) return true
  return people.every((entry) => !String(entry ?? '').trim())
}

export async function refillPeopleForSource(
  supabase: SupabaseClient,
  options: {
    shopIds: string[]
    shopName: string
    shopState: string | null
    eventSourcePageUrl: string | null
    robots: RobotsCache
  },
): Promise<PeopleRefillResult> {
  const result: PeopleRefillResult = { attempts: 0, filled: 0, warnings: 0 }
  if (options.shopIds.length === 0) return result

  const cutoff = eventListCutoffIso()
  const cooldown = refillCooldownIso()
  const bookmanagerConfigCache = new Map<string, BookmanagerStoreConfig | null>()
  const deadline = Date.now() + DETAIL_BUDGET_MS

  type RefillRow = {
    id: string
    event_url: string | null
    external_id: string | null
    people: string[] | null
    people_checked_at?: string | null
  }

  let peopleCheckedColumnMissing = false
  const primary = await supabase
    .from('shop_events')
    .select('id, event_url, external_id, people, people_checked_at')
    .in('shop_id', options.shopIds)
    .eq('source', 'auto')
    .eq('edited_manually', false)
    .eq('status', 'published')
    .gte('starts_at', cutoff)
    .or(`people_checked_at.is.null,people_checked_at.lt.${cooldown}`)
    .order('starts_at', { ascending: true })
    .limit(50)

  let data = primary.data as RefillRow[] | null
  let error = primary.error
  if (error?.message?.includes('people_checked_at')) {
    peopleCheckedColumnMissing = true
    const fallback = await supabase
      .from('shop_events')
      .select('id, event_url, external_id, people')
      .in('shop_id', options.shopIds)
      .eq('source', 'auto')
      .eq('edited_manually', false)
      .eq('status', 'published')
      .gte('starts_at', cutoff)
      .order('starts_at', { ascending: true })
      .limit(50)
    data = fallback.data as RefillRow[] | null
    error = fallback.error
  }
  if (error) {
    result.warnings += 1
    console.warn('People refill query failed:', error.message)
    return result
  }

  const candidates = (data ?? [])
    .filter((row) => {
      if (!isEmptyPeople(row.people)) return false
      const checkedAt = row.people_checked_at
      if (!peopleCheckedColumnMissing && checkedAt && checkedAt >= cooldown) return false
      return true
    })
    .slice(0, MAX_REFILL_ATTEMPTS_PER_SOURCE)

  for (const row of candidates) {
    if (Date.now() >= deadline) break
    if (result.attempts >= MAX_REFILL_ATTEMPTS_PER_SOURCE) break

    const detailUrl =
      (typeof row.event_url === 'string' && row.event_url.trim()) ||
      (typeof row.external_id === 'string' && row.external_id.startsWith('http')
        ? row.external_id.trim()
        : '')
    if (!detailUrl) continue

    result.attempts += 1
    const checkedAt = new Date().toISOString()

    let performers: string[] = []
    try {
      performers = await fetchStructuredPerformersForEventUrl(detailUrl, {
        robots: options.robots,
        shopName: options.shopName,
        shopTimezone: timezoneFromShopState(options.shopState),
        eventSourcePageUrl: options.eventSourcePageUrl,
        bookmanagerConfigCache,
      })
    } catch (err) {
      result.warnings += 1
      const code =
        err instanceof Error
          ? ((err as NodeJS.ErrnoException).code ??
            (err.cause as NodeJS.ErrnoException | undefined)?.code ??
            err.message)
          : String(err)
      console.warn('People detail fetch warning:', { eventId: row.id, code })
    }

    const patch: Record<string, unknown> = {}
    if (!peopleCheckedColumnMissing) {
      patch.people_checked_at = checkedAt
    }
    if (performers.length > 0) {
      patch.people = performers
      patch.people_from_title = false
      result.filled += 1
    }

    if (Object.keys(patch).length === 0) continue

    const { error: updateError } = await supabase.from('shop_events').update(patch).eq('id', row.id)
    if (updateError?.message?.includes('people_checked_at') && patch.people_checked_at) {
      delete patch.people_checked_at
      if (Object.keys(patch).length > 0) {
        const retry = await supabase.from('shop_events').update(patch).eq('id', row.id)
        if (retry.error) {
          result.warnings += 1
          console.warn('People refill update failed:', retry.error.message)
        }
      }
    } else if (updateError) {
      result.warnings += 1
      console.warn('People refill update failed:', updateError.message)
    }
  }

  return result
}
