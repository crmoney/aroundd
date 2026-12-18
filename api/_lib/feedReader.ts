import Parser from 'rss-parser'
import { parse as parseHtml } from 'node-html-parser'
import { fetchUrlContent, RobotsCache, validatePublicUrl } from './eventReader.js'

const FEED_ACCEPT =
  'application/rss+xml, application/atom+xml, application/xml;q=0.9, text/xml;q=0.9, */*;q=0.5'
const SNIPPET_MAX = 400

export type FeedItem = {
  title: string
  link: string
  snippet: string
  publishedAt: Date | null
}

function plainText(value: string | undefined): string {
  if (!value) return ''
  return parseHtml(value).text.replace(/\s+/g, ' ').trim()
}

/** Cut at a word boundary so the model only ever sees a short teaser, never the article. */
export function shortSnippet(value: string, max = SNIPPET_MAX): string {
  if (value.length <= max) return value
  const cut = value.slice(0, max)
  const lastSpace = cut.lastIndexOf(' ')
  return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).trim()}…`
}

function normalizeLink(raw: string | undefined, feedUrl: string): string | null {
  const value = raw?.trim()
  if (!value) return null
  try {
    const url = new URL(value, feedUrl)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
    return url.toString().slice(0, 500)
  } catch {
    return null
  }
}

function itemDate(item: Parser.Item): Date | null {
  const raw = item.isoDate ?? item.pubDate
  if (!raw) return null
  const date = new Date(raw)
  return Number.isNaN(date.getTime()) ? null : date
}

const parser = new Parser()

/** Fetch an RSS/Atom feed through the same SSRF, robots, throttle and timeout guards as event pages. */
export async function readFeed(feedUrl: string, robots: RobotsCache): Promise<FeedItem[]> {
  const url = validatePublicUrl(feedUrl)
  await robots.assertAllowed(url)
  const { body, finalUrl } = await fetchUrlContent(url, FEED_ACCEPT)

  let feed: Parser.Output<Record<string, unknown>>
  try {
    feed = await parser.parseString(body)
  } catch {
    throw new Error('not_supported')
  }

  const items: FeedItem[] = []
  for (const item of feed.items ?? []) {
    const title = plainText(item.title)
    const link = normalizeLink(item.link, finalUrl)
    if (!title || !link) continue
    // RSS <description> becomes contentSnippet; Atom <summary> is the teaser and <content> may be the full article.
    const teaser = plainText(item.summary) || item.contentSnippet?.replace(/\s+/g, ' ').trim() || ''
    items.push({
      title: title.slice(0, 300),
      link,
      snippet: shortSnippet(teaser),
      publishedAt: itemDate(item),
    })
  }
  return items
}
