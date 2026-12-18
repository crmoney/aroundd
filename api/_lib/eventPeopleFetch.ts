import { sanitizeAutoEventPerformers } from './eventNormalize.js'
import {
  fetchUrlContent,
  parseEventsFromHtml,
  RobotsCache,
  validatePublicUrl,
} from './eventReader.js'

const HTML_ACCEPT = 'text/html,application/xhtml+xml,text/plain'

function isHtmlContent(contentType: string): boolean {
  return contentType.includes('text/html') || contentType.includes('application/xhtml')
}

export type StructuredPerformersContext = {
  robots: RobotsCache
  placeName: string
}

/** Re-fetch one event detail page and return sanitized performer names from JSON-LD only. */
export async function fetchStructuredPerformersForEventUrl(
  rawPageUrl: string,
  ctx: StructuredPerformersContext,
): Promise<string[]> {
  const pageUrl = validatePublicUrl(rawPageUrl)
  await ctx.robots.assertAllowed(pageUrl)

  const { body, contentType, finalUrl } = await fetchUrlContent(pageUrl, HTML_ACCEPT)
  if (!isHtmlContent(contentType)) return []
  const events = parseEventsFromHtml(body, finalUrl)
  return sanitizeAutoEventPerformers(events[0]?.performers ?? [], ctx.placeName)
}
