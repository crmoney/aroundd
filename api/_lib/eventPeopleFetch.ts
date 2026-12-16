import {
  fetchBookmanagerEventDetail,
  isBookmanagerSiteHtml,
  mapBookmanagerRowToFact,
  parseBookmanagerStoreConfig,
  type BookmanagerStoreConfig,
} from './bookmanager.js'
import { sanitizeAutoEventPerformers } from './eventNormalize.js'
import {
  fetchUrlContent,
  parseEventsFromHtml,
  RobotsCache,
  validatePublicUrl,
} from './eventReader.js'

const HTML_ACCEPT = 'text/html,application/xhtml+xml,text/calendar,text/plain'

function isHtmlContent(contentType: string): boolean {
  return contentType.includes('text/html') || contentType.includes('application/xhtml')
}

export function bookmanagerEventIdFromUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl)
    const match = parsed.pathname.match(/\/events\/(\d+)\/?$/)
    return match?.[1] ?? null
  } catch {
    return null
  }
}

async function loadBookmanagerConfigForSource(
  sourcePageUrl: string,
  robots: RobotsCache,
  cache: Map<string, BookmanagerStoreConfig | null>,
): Promise<BookmanagerStoreConfig | null> {
  let origin: string
  try {
    origin = new URL(sourcePageUrl).origin
  } catch {
    return null
  }

  if (cache.has(origin)) {
    return cache.get(origin) ?? null
  }

  try {
    const sourceUrl = validatePublicUrl(sourcePageUrl)
    await robots.assertAllowed(sourceUrl)
    const { body, contentType } = await fetchUrlContent(sourceUrl, HTML_ACCEPT)
    if (!isHtmlContent(contentType) || !isBookmanagerSiteHtml(body)) {
      cache.set(origin, null)
      return null
    }
    const config = parseBookmanagerStoreConfig(body, sourcePageUrl)
    cache.set(origin, config)
    return config
  } catch {
    cache.set(origin, null)
    return null
  }
}

export type StructuredPerformersContext = {
  robots: RobotsCache
  shopName: string
  shopTimezone: string
  /** shop_event_sources.url for this shop (Bookmanager list page). */
  eventSourcePageUrl: string | null
  bookmanagerConfigCache: Map<string, BookmanagerStoreConfig | null>
}

/** Re-fetch one event detail page/API and return sanitized performer names from structured fields only. */
export async function fetchStructuredPerformersForEventUrl(
  rawPageUrl: string,
  ctx: StructuredPerformersContext,
): Promise<string[]> {
  const pageUrl = validatePublicUrl(rawPageUrl)
  await ctx.robots.assertAllowed(pageUrl)

  const bookmanagerEventId = bookmanagerEventIdFromUrl(rawPageUrl)
  if (bookmanagerEventId) {
    let sourcePageUrl = ctx.eventSourcePageUrl
    if (!sourcePageUrl) {
      try {
        sourcePageUrl = `${new URL(rawPageUrl).origin}/events`
      } catch {
        sourcePageUrl = null
      }
    }
    if (sourcePageUrl) {
      const config = await loadBookmanagerConfigForSource(
        sourcePageUrl,
        ctx.robots,
        ctx.bookmanagerConfigCache,
      )
      if (config) {
        const detail = await fetchBookmanagerEventDetail(config, bookmanagerEventId)
        const fact = detail
          ? mapBookmanagerRowToFact(detail, config.publicOrigin, ctx.shopTimezone)
          : null
        return sanitizeAutoEventPerformers(fact?.performers ?? [], ctx.shopName)
      }
    }
  }

  const { body, contentType, finalUrl } = await fetchUrlContent(pageUrl, HTML_ACCEPT)
  if (!isHtmlContent(contentType)) return []
  const events = parseEventsFromHtml(body, finalUrl)
  return sanitizeAutoEventPerformers(events[0]?.performers ?? [], ctx.shopName)
}
