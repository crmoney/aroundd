import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { performersFromBookmanagerDescription, performersFromBookmanagerRow } from './bookmanager.js'

describe('performersFromBookmanagerDescription', () => {
  it('keeps names when <strong> is followed by a bio lead-in', () => {
    const html = `<p><strong>Schneider K. Rancy</strong> is a Pushcart Prize-nominated writer.</p>
<p><strong>Julia Kornberg</strong> is a writer from Argentina based in New York City.</p>
<p><strong>Event guidelines:</strong> Each ticket includes a book.</p>`
    assert.deepEqual(performersFromBookmanagerDescription(html), [
      'Schneider K. Rancy',
      'Julia Kornberg',
    ])
  })

  it('rejects ABOUT THIS EVENT and bold book titles', () => {
    const html = `<p><strong>ABOUT THIS EVENT</strong> Doors open at 7.</p>
<p><strong>THE COLDEST WAR</strong> is out now from the publisher.</p>`
    assert.deepEqual(performersFromBookmanagerDescription(html), [])
  })

  it('strips About prefix and accepts when bio follows the strong tag', () => {
    const html = `<p><strong>About Evan Brooke</strong> Evan Brooke is an author based in Texas.</p>`
    assert.deepEqual(performersFromBookmanagerDescription(html), ['Evan Brooke'])
  })
})

describe('performersFromBookmanagerRow', () => {
  it('merges API person arrays and description bios', () => {
    const row = {
      id: 1,
      title: 'Test',
      date: '20261105',
      start_time: '19:00:00',
      description:
        '<p><strong>Jane Example</strong> is an author.</p><p><strong>John Sample</strong> is a poet.</p>',
      authors: [{ name: 'Listed Author' }],
    }
    const names = performersFromBookmanagerRow(row)
    assert.ok(names.includes('Listed Author'))
    assert.ok(names.includes('Jane Example'))
    assert.ok(names.includes('John Sample'))
  })
})
