import 'dotenv/config'
import { parse as parseHtml } from 'node-html-parser'
import { fetchUrlContent } from '../api/_lib/eventReader.js'
import { getServiceSupabase } from '../api/_lib/supabaseAdmin.js'

const supabase = getServiceSupabase()

const { data } = await supabase
  .from('shop_events')
  .select('title, event_url, shop:shops(name, website)')
  .eq('source', 'auto')
  .not('event_url', 'is', null)
  .gte('starts_at', new Date().toISOString())
  .limit(500)

const urls = []
for (const row of data ?? []) {
  const url = String(row.event_url ?? '')
  const shop = row.shop
  const website = (Array.isArray(shop) ? shop[0] : shop)?.website ?? ''
  if (/bookpassage|mcnallyjackson|booksaremagic/i.test(url + website)) {
    urls.push({ title: row.title, url })
  }
}
console.log('Found', urls.length, 'candidate URLs')
for (const item of urls.slice(0, 6)) {
  console.log('\n===', item.title, '===', item.url)
  try {
    const { body } = await fetchUrlContent(new URL(item.url), 'text/html')
    const root = parseHtml(body)
    for (const script of root.querySelectorAll('script[type="application/ld+json"]')) {
      console.log('JSON-LD:', script.text?.trim().slice(0, 2500))
    }
    for (const item of root.querySelectorAll('.event-list__details--item, .event-details__*')) {
      const t = item.text?.trim()
      if (t && t.length < 300) console.log('HTML block:', t)
    }
    const authorish = root.querySelectorAll('[class*="author"], [class*="performer"], [class*="guest"]')
    for (const el of authorish.slice(0, 5)) {
      console.log('class', el.classNames, el.text?.trim().slice(0, 200))
    }
  } catch (e) {
    console.log('fetch error', e.message)
  }
}
