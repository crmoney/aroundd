#!/usr/bin/env node
/**
 * Dev-only: npx tsx scripts/test-event-reader.mjs <url>
 */
const url = process.argv[2]?.trim()
if (!url) {
  console.error('Usage: npx tsx scripts/test-event-reader.mjs <url>')
  process.exit(1)
}

const { readEventsFromUrl, RobotsCache } = await import('../api/_lib/eventReader.ts')

const { events, finalUrl } = await readEventsFromUrl(url, {
  checkRobots: false,
  shopTimezone: 'America/New_York',
  robots: new RobotsCache(),
})

const compact = events.map((event) => ({
  title: event.title,
  startLocal: new Date(event.startDate).toLocaleString('en-US', { timeZone: 'America/New_York' }),
  endLocal: event.endDate
    ? new Date(event.endDate).toLocaleString('en-US', { timeZone: 'America/New_York' })
    : null,
  url: event.eventUrl,
}))

console.log(JSON.stringify({ finalUrl, count: events.length, events: compact }, null, 2))
