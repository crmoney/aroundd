import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { planEventTextCleanup } from './eventTextCleanup.js'
import { parseIcsEvents, parseIcsLocation } from './eventReader.js'
import { decodeHtmlEntities, htmlToPlainLines, htmlToPlainText } from './plainText.js'

const DAY = 24 * 60 * 60 * 1000

function icsStamp(date: Date): string {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
}

describe('htmlToPlainText', () => {
  it('strips tags, decodes entities, collapses whitespace and trims', () => {
    assert.equal(
      htmlToPlainText(
        "<p><span style='color: rgb(51, 51, 51);'>Ships&nbsp;Café &amp; Bar</span></p>\n  <p>It&#39;s&#x20;open</p>",
      ),
      "Ships Café & Bar It's open",
    )
  })

  it('handles double-encoded markup and leaves ordinary text alone', () => {
    assert.equal(htmlToPlainText('&lt;p&gt;Trivia &amp;amp; wings&lt;/p&gt;'), 'Trivia & wings')
    assert.equal(htmlToPlainText('R&B night: 2 < 3 & AT&T'), 'R&B night: 2 < 3 & AT&T')
    assert.equal(htmlToPlainText(null), '')
  })

  it('drops scripts, styles and comments', () => {
    assert.equal(htmlToPlainText('<style>p{color:red}</style><!-- x -->Hi<script>alert(1)</script>'), 'Hi')
  })

  it('keeps block breaks as separate lines', () => {
    assert.deepEqual(htmlToPlainLines('<p>The Grand Hall</p><p>12 Bull St<br>Savannah, GA</p>'), [
      'The Grand Hall',
      '12 Bull St',
      'Savannah, GA',
    ])
  })

  it('decodes numeric entities safely', () => {
    assert.equal(decodeHtmlEntities('&#8217;&#x2014;&#0;&bogus;'), '’—&bogus;')
  })
})

describe('.ics LOCATION', () => {
  it('uses the first line as venue name and the rest as the address', () => {
    const place = parseIcsLocation('<p><span style="color: rgb(51,51,51)">The Grand Hall</span></p><p>12 Bull St</p><p>Savannah, GA 31401</p>')
    assert.deepEqual(place?.venue, { name: 'The Grand Hall', address: '12 Bull St, Savannah, GA 31401' })
    assert.equal(place?.location?.street, '12 Bull St')
    assert.equal(place?.location?.city, 'Savannah')
  })

  it('leaves the address empty for a one-line location and both empty for no location', () => {
    assert.deepEqual(parseIcsLocation('Forsyth Park')?.venue, { name: 'Forsyth Park', address: null })
    assert.equal(parseIcsLocation(''), null)
    assert.equal(parseIcsLocation('<p>&nbsp;</p>'), null)
  })

  it('parses HTML-laden feeds into plain events', () => {
    const start = new Date(Date.now() + 2 * DAY)
    const ics = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'BEGIN:VEVENT',
      'UID:html-1@example.com',
      `DTSTART:${icsStamp(start)}`,
      'SUMMARY:<b>Open Mic</b> &amp; Jam',
      "LOCATION:<p><span style='color: rgb(51\\, 51\\, 51)'>Sentient Bean</span></p>\\n13 E Park Ave",
      'DESCRIPTION:<p>Sign-up at 7&nbsp;pm.</p>',
      'END:VEVENT',
      'BEGIN:VEVENT',
      'UID:html-2@example.com',
      `DTSTART:${icsStamp(start)}`,
      'SUMMARY:Library Story Time',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n')
    const events = parseIcsEvents(ics)
    const mic = events.find((event) => event.title === 'Open Mic & Jam')
    assert.ok(mic)
    assert.deepEqual(mic.venue, { name: 'Sentient Bean', address: '13 E Park Ave' })
    assert.equal(mic.description, 'Sign-up at 7 pm.')
    const story = events.find((event) => event.title === 'Library Story Time')
    assert.deepEqual(story?.venue, { name: null, address: null })
  })
})

describe('saved event cleanup', () => {
  it('cleans HTML fields and splits a multi-line venue', () => {
    const patch = planEventTextCleanup({
      id: '1',
      title: 'Trivia &amp; Wings',
      description: '<p>Teams of up to 6.</p>',
      venue_name: "<p><span style='color: rgb(51, 51, 51)'>Pinkie Masters</span></p><p>318 Drayton St</p>",
      venue_address: null,
    })
    assert.deepEqual(patch, {
      title: 'Trivia & Wings',
      description: 'Teams of up to 6.',
      venue_name: 'Pinkie Masters',
      venue_address: '318 Drayton St',
    })
  })

  it('leaves clean rows and plain descriptions untouched', () => {
    assert.equal(
      planEventTextCleanup({
        id: '2',
        title: 'Live Music',
        description: 'Doors at 7.\nShow at 8.',
        venue_name: null,
        venue_address: null,
      }),
      null,
    )
  })
})
