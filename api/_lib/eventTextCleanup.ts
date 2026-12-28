import type { SupabaseClient } from '@supabase/supabase-js'
import { htmlToPlainLines, htmlToPlainText } from './plainText.js'

export type StoredEventText = {
  id: string
  title: string
  description: string | null
  venue_name: string | null
  venue_address: string | null
}

export type EventTextPatch = Partial<Omit<StoredEventText, 'id'>>

const MARKUP = /<\/?[a-z!?][^>]*>|&(?:#x?[0-9a-f]+|[a-z][a-z0-9]*);/i

/**
 * Plain-text version of a saved event's text fields, or null when nothing changes.
 * Descriptions without markup are left alone so hand-written line breaks survive.
 * A venue_name holding several lines (an old .ics LOCATION) keeps the first line;
 * the rest becomes venue_address when that is empty.
 */
export function planEventTextCleanup(row: StoredEventText): EventTextPatch | null {
  const patch: EventTextPatch = {}

  const title = htmlToPlainText(row.title).slice(0, 300)
  if (title && title !== row.title) patch.title = title

  if (row.description != null && MARKUP.test(row.description)) {
    patch.description = htmlToPlainText(row.description).slice(0, 1000) || null
  }

  let venueAddress = row.venue_address == null ? null : htmlToPlainText(row.venue_address).slice(0, 300) || null
  let venueName = row.venue_name
  if (row.venue_name != null) {
    const lines = htmlToPlainLines(row.venue_name)
    venueName = lines[0]?.slice(0, 200) ?? null
    if (!venueAddress && lines.length > 1) venueAddress = lines.slice(1).join(', ').slice(0, 300)
  }
  if (venueName !== row.venue_name) patch.venue_name = venueName
  if (venueAddress !== row.venue_address) patch.venue_address = venueAddress

  return Object.keys(patch).length > 0 ? patch : null
}

export type EventTextCleanupSummary = {
  scanned: number
  changed: number
  updated: number
  failed: number
  samples: Array<{ id: string; before: Partial<StoredEventText>; after: EventTextPatch }>
}

const PAGE_SIZE = 1000

export async function runEventTextCleanup(
  supabase: SupabaseClient,
  options: { apply: boolean; log?: (line: string) => void },
): Promise<EventTextCleanupSummary> {
  const log = options.log ?? (() => {})
  const summary: EventTextCleanupSummary = { scanned: 0, changed: 0, updated: 0, failed: 0, samples: [] }

  let lastId: string | null = null
  for (;;) {
    let query = supabase
      .from('shop_events')
      .select('id, title, description, venue_name, venue_address')
      .order('id')
      .limit(PAGE_SIZE)
    if (lastId) query = query.gt('id', lastId)
    const { data, error } = await query
    if (error) throw new Error(`Failed to load events: ${error.message}`)
    const rows = (data ?? []) as StoredEventText[]
    if (rows.length === 0) break
    lastId = rows[rows.length - 1].id

    for (const row of rows) {
      summary.scanned += 1
      const patch = planEventTextCleanup(row)
      if (!patch) continue
      summary.changed += 1
      if (summary.samples.length < 10) {
        const before: Partial<StoredEventText> = {}
        for (const key of Object.keys(patch) as Array<keyof EventTextPatch>) before[key] = row[key] as never
        summary.samples.push({ id: row.id, before, after: patch })
      }
      if (!options.apply) continue

      const { error: updateError } = await supabase.from('shop_events').update(patch).eq('id', row.id)
      if (updateError) {
        summary.failed += 1
        console.error('Event text cleanup failed:', { eventId: row.id, error: updateError.message })
      } else {
        summary.updated += 1
      }
    }
    log(`Scanned ${summary.scanned} events, ${summary.changed} need cleaning`)
    if (rows.length < PAGE_SIZE) break
  }

  return summary
}
