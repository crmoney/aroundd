/**
 * One-off: inspect raw Bookmanager / IndieCommerce / Eventbrite person fields.
 * npx tsx scripts/investigate-structured-people.ts
 */
import 'dotenv/config'
import { parse as parseHtml } from 'node-html-parser'
import {
  fetchBookmanagerEventDetail,
  fetchBookmanagerEventList,
  parseBookmanagerStoreConfig,
} from '../api/_lib/bookmanager.js'
import { fetchUrlContent } from '../api/_lib/eventReader.js'
import { getServiceSupabase } from '../api/_lib/supabaseAdmin.js'

const HTML_ACCEPT = 'text/html,application/xhtml+xml'

function pickPersonFields(obj: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(obj)) {
    const k = key.toLowerCase()
    if (
      /author|guest|present|perform|contribut|participant|speaker|host|creator|writer|artist|name|book/i.test(
        k,
      )
    ) {
      out[key] = value
    }
  }
  return out
}

function collectJsonLd(html: string): unknown[] {
  const root = parseHtml(html)
  const out: unknown[] = []
  for (const script of root.querySelectorAll('script[type="application/ld+json"]')) {
    const raw = script.text?.trim()
    if (!raw) continue
    try {
      out.push(JSON.parse(raw))
    } catch {
      // skip
    }
  }
  return out
}

function authorLabelsFromHtml(html: string): string[] {
  const root = parseHtml(html)
  const lines: string[] = []
  for (const el of root.querySelectorAll('*')) {
    const text = el.text?.trim() ?? ''
    if (/^(author|featuring|with|guest|presenter)s?\s*:/i.test(text) && text.length < 200) {
      lines.push(text)
    }
  }
  return [...new Set(lines)].slice(0, 15)
}

async function investigateBookmanager(sourceUrl: string, titleNeedle: string) {
  console.log('\n=== Bookmanager', sourceUrl, '===')
  const { body } = await fetchUrlContent(new URL(sourceUrl), HTML_ACCEPT)
  const config = parseBookmanagerStoreConfig(body, sourceUrl)
  if (!config) {
    console.log('No bookmanager config')
    return
  }
  const rows = await fetchBookmanagerEventList(config, 'America/New_York', { limit: 50, offset: 0 })
  const hits = rows.filter((r) => String(r.title ?? '').toLowerCase().includes(titleNeedle.toLowerCase()))
  const sample = hits.slice(0, 3)
  if (sample.length === 0) {
    console.log('No list rows matching', titleNeedle, '- first 3 list titles:')
    for (const r of rows.slice(0, 3)) {
      console.log(' -', r.title, 'id=', r.id)
      console.log('   person fields:', JSON.stringify(pickPersonFields(r as Record<string, unknown>), null, 2))
    }
    return
  }
  for (const row of sample) {
    console.log('\n--- LIST id', row.id, row.title, '---')
    console.log(JSON.stringify(pickPersonFields(row as Record<string, unknown>), null, 2))
    const detail = await fetchBookmanagerEventDetail(config, String(row.id))
    console.log('--- GET id', row.id, '---')
    console.log(JSON.stringify(detail ? pickPersonFields(detail as Record<string, unknown>) : null, null, 2))
    if (detail) {
      console.log('--- GET all top-level keys ---', Object.keys(detail as object).join(', '))
    }
  }
}

async function investigateIndieCommerce(eventUrl: string) {
  console.log('\n=== IndieCommerce detail', eventUrl, '===')
  const { body, finalUrl } = await fetchUrlContent(new URL(eventUrl), HTML_ACCEPT)
  console.log('finalUrl:', finalUrl)
  const ld = collectJsonLd(body)
  for (const [i, block] of ld.entries()) {
    console.log(`JSON-LD [${i}]:`, JSON.stringify(block, null, 2).slice(0, 4000))
  }
  const labels = authorLabelsFromHtml(body)
  if (labels.length) console.log('HTML labels:', labels)
}

async function main() {
  await investigateBookmanager('https://www.booksaremagic.net/events', 'Rancy')

  const supabase = getServiceSupabase()
  const { data: indieEvents } = await supabase
    .from('shop_events')
    .select('title, event_url, shop:shops(name, website)')
    .eq('source', 'auto')
    .ilike('title', '%w/%')
    .limit(20)

  const passage = (indieEvents ?? []).filter((e) => {
    const shop = e.shop as { name?: string; website?: string } | null
    return shop?.website?.includes('bookpassage') || shop?.name?.toLowerCase().includes('book passage')
  })
  const mcnally = (indieEvents ?? []).filter((e) => {
    const shop = e.shop as { name?: string; website?: string } | null
    return shop?.website?.includes('mcnallyjackson') || shop?.name?.toLowerCase().includes('mcnally')
  })

  for (const row of passage.slice(0, 3)) {
    if (row.event_url) await investigateIndieCommerce(String(row.event_url))
  }
  for (const row of mcnally.slice(0, 3)) {
    if (row.event_url) await investigateIndieCommerce(String(row.event_url))
  }

  const { data: eb } = await supabase
    .from('shop_events')
    .select('title, event_url')
    .eq('source', 'auto')
    .ilike('event_url', '%eventbrite%')
    .limit(5)

  for (const row of (eb ?? []).slice(0, 2)) {
    if (!row.event_url) continue
    console.log('\n=== Eventbrite', row.title, '===')
    const { body } = await fetchUrlContent(new URL(String(row.event_url)), HTML_ACCEPT)
    const ld = collectJsonLd(body)
    for (const block of ld) {
      const s = JSON.stringify(block, null, 2)
      if (/performer|organizer|Event/i.test(s)) console.log(s.slice(0, 3500))
    }
  }
}

main().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
