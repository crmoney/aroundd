import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  isSquarespaceHtml,
  isTribeEventsCalendarHtml,
  parseSquarespaceEvents,
  parseTribeEventsPage,
  tribeEventsApiUrl,
  wordpressApiRoot,
} from './calendarFormats.js'
import { matchPlaceInTown, textClearlySaysFree } from './eventNormalize.js'
import { normalizeEventDate, parseEventsFromHtml, parseIcsEvents, parseLocationText } from './eventReader.js'

const DAY = 24 * 60 * 60 * 1000

function icsStamp(date: Date): string {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
}

describe('.ics feeds', () => {
  const start = new Date(Date.now() + 3 * DAY)
  const end = new Date(start.getTime() + 2 * 60 * 60 * 1000)
  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'BEGIN:VEVENT',
    'UID:jazz-1@example.com',
    `DTSTART:${icsStamp(start)}`,
    `DTEND:${icsStamp(end)}`,
    'SUMMARY:Jazz in the Park',
    'LOCATION:Forsyth Park\\, 2 W Gaston St\\, Savannah\\, GA 31401',
    'DESCRIPTION:Bring a blanket. Free and open to the public.',
    'URL:https://example.com/events/jazz',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'UID:gala-1@example.com',
    `DTSTART:${icsStamp(start)}`,
    'SUMMARY:Spring Gala',
    'LOCATION:The Grand Hall',
    'DESCRIPTION:Tickets $40. Free parking on site.',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n')

  it('reads LOCATION, DESCRIPTION and only marks clearly free events as free', () => {
    const events = parseIcsEvents(ics)
    const jazz = events.find((event) => event.title === 'Jazz in the Park')
    const gala = events.find((event) => event.title === 'Spring Gala')
    assert.ok(jazz && gala)
    assert.equal(jazz.isFree, true)
    assert.equal(jazz.location?.name, 'Forsyth Park')
    assert.equal(jazz.location?.street, '2 W Gaston St')
    assert.equal(jazz.location?.city, 'Savannah')
    assert.equal(jazz.location?.region, 'GA')
    assert.match(jazz.description ?? '', /Bring a blanket/)
    assert.equal(gala.isFree, false)
    assert.equal(gala.priceText, null)
    assert.equal(gala.location?.name, 'The Grand Hall')
  })

  it('expands recurring events into separate occurrences with distinct ids', () => {
    const weekly = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'BEGIN:VEVENT',
      'UID:trivia@example.com',
      `DTSTART:${icsStamp(new Date(Date.now() + DAY))}`,
      'RRULE:FREQ=WEEKLY;COUNT=4',
      'SUMMARY:Tuesday Trivia',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n')
    const events = parseIcsEvents(weekly)
    assert.equal(events.length, 4)
    assert.equal(new Set(events.map((event) => event.externalId)).size, 4)
  })
})

describe('free text detection', () => {
  it('needs clear wording', () => {
    assert.equal(textClearlySaysFree('Free admission'), true)
    assert.equal(textClearlySaysFree('Movie Night (Free)'), true)
    assert.equal(textClearlySaysFree('No cover charge'), true)
    assert.equal(textClearlySaysFree('Free parking available'), false)
    assert.equal(textClearlySaysFree('Gluten-free pastry class'), false)
    assert.equal(textClearlySaysFree('Feel free to bring a friend'), false)
  })
})

describe('location parsing', () => {
  it('handles a street-only location', () => {
    const location = parseLocationText('123 Main Street, Charleston, SC 29401')
    assert.equal(location?.name, undefined)
    assert.equal(location?.street, '123 Main Street')
    assert.equal(location?.city, 'Charleston')
  })
})

describe('place matching for town-wide sources', () => {
  const places = [
    { id: 'a', name: 'The Starland Yard', address: '2411 De Soto Ave, Savannah, GA 31401' },
    { id: 'b', name: "Pinkie Master's", address: '318 Drayton Street, Savannah, GA 31401' },
  ]

  it('matches by name, ignoring case, punctuation and a leading "the"', () => {
    assert.equal(matchPlaceInTown({ name: 'starland yard' }, places)?.id, 'a')
    assert.equal(matchPlaceInTown({ name: 'Pinkie Masters' }, places)?.id, 'b')
  })

  it('falls back to the street address', () => {
    assert.equal(matchPlaceInTown({ name: 'Back patio', street: '318 Drayton St' }, places)?.id, 'b')
  })

  it('returns null when nothing matches', () => {
    assert.equal(matchPlaceInTown({ name: 'City Market', street: '219 W Bryan St' }, places), null)
  })
})

describe('JSON-LD', () => {
  it('converts offset-less local times using the venue timezone', () => {
    assert.equal(normalizeEventDate('2026-07-04T19:00', 'America/New_York'), '2026-07-04T23:00:00.000Z')
    assert.equal(normalizeEventDate('2026-07-04T19:00:00-04:00', 'America/New_York'), '2026-07-04T19:00:00-04:00')
  })

  it('reads events from ld+json scripts', () => {
    const html = `<html><head><script type="application/ld+json">${JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'MusicEvent',
      name: 'Live Music: Porch Sessions',
      startDate: '2026-07-04T19:00',
      location: { '@type': 'Place', name: 'Starland Yard', address: { addressLocality: 'Savannah' } },
      offers: { price: '0' },
    })}</script></head></html>`
    const [event] = parseEventsFromHtml(html, 'https://example.com/e', 'America/New_York')
    assert.equal(event?.title, 'Porch Sessions')
    assert.equal(event?.isFree, true)
    assert.equal(event?.location?.city, 'Savannah')
  })
})

describe('The Events Calendar (WordPress)', () => {
  it('detects the plugin and builds the REST URL from the api.w.org link', () => {
    const html =
      '<link rel="https://api.w.org/" href="https://town.example/news/wp-json/" /><div class="tribe-events-view"></div>'
    assert.equal(isTribeEventsCalendarHtml(html), true)
    const root = wordpressApiRoot(html, 'https://town.example/events/')
    assert.equal(root, 'https://town.example/news/wp-json/')
    assert.match(tribeEventsApiUrl(root, 90), /^https:\/\/town\.example\/news\/wp-json\/tribe\/events\/v1\/events\?start_date=/)
  })

  it('parses events, venues, cost and pagination', () => {
    const body = JSON.stringify({
      events: [
        {
          id: 10,
          url: 'https://town.example/event/market/',
          title: 'Farmers Market &amp; Music',
          utc_start_date: '2026-07-04 13:00:00',
          utc_end_date: '2026-07-04 17:00:00',
          cost: 'Free',
          cost_details: { values: [] },
          venue: { venue: 'Forsyth Park', address: '2 W Gaston St', city: 'Savannah', state: 'GA' },
        },
        {
          id: 11,
          url: 'https://town.example/event/gala/',
          title: 'Cancelled: Spring Gala',
          utc_start_date: '2026-07-05 23:00:00',
          cost: '$40',
          cost_details: { values: ['40'] },
          venue: [],
        },
      ],
      next_rest_url: 'https://town.example/wp-json/tribe/events/v1/events?page=2',
    })
    const { events, nextUrl } = parseTribeEventsPage(body)
    assert.equal(nextUrl, 'https://town.example/wp-json/tribe/events/v1/events?page=2')
    assert.equal(events[0]?.title, 'Farmers Market & Music')
    assert.equal(events[0]?.startDate, '2026-07-04T13:00:00.000Z')
    assert.equal(events[0]?.isFree, true)
    assert.equal(events[0]?.location?.name, 'Forsyth Park')
    assert.equal(events[1]?.title, 'Spring Gala')
    assert.equal(events[1]?.cancelled, true)
    assert.equal(events[1]?.isFree, false)
    assert.equal(events[1]?.priceText, '$40')
  })
})

describe('Squarespace events', () => {
  it('detects Squarespace and parses upcoming items', () => {
    assert.equal(isSquarespaceHtml('<script src="https://static1.squarespace.com/x.js"></script>'), true)
    const body = JSON.stringify({
      upcoming: [
        {
          title: 'Paint Night',
          fullUrl: '/events/paint-night',
          startDate: Date.UTC(2026, 6, 4, 23),
          endDate: Date.UTC(2026, 6, 5, 1),
          excerpt: '<p>All supplies included. $35 per person.</p>',
          location: { addressTitle: 'Starland Yard', addressLine1: '2411 De Soto Ave', addressLine2: 'Savannah, GA, 31401' },
        },
      ],
    })
    const [event] = parseSquarespaceEvents(body, 'https://venue.example/events')
    assert.equal(event?.eventUrl, 'https://venue.example/events/paint-night')
    assert.equal(event?.startDate, '2026-07-04T23:00:00.000Z')
    assert.equal(event?.isFree, false)
    assert.equal(event?.location?.city, 'Savannah')
    assert.equal(event?.location?.region, 'GA')
  })
})
