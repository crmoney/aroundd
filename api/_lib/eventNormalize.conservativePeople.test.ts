import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { conservativePeopleFromTitle, validateConservativePersonName } from './eventNormalize.js'

function expectNames(title: string, expected: string[]): void {
  const actual = conservativePeopleFromTitle(title)
  assert.deepEqual(
    actual,
    expected,
    `Title: ${JSON.stringify(title)}\nExpected: ${JSON.stringify(expected)}\nActual:   ${JSON.stringify(actual)}`,
  )
}

describe('conservativePeopleFromTitle', () => {
  it('extracts names after with / w/ / featuring', () => {
    expectNames('Live Music with Jane Doe', ['Jane Doe'])
    expectNames('Sunday Brunch w/ Marcus Allen', ['Marcus Allen'])
    expectNames('Jazz on the Square featuring Lena Ortiz', ['Lena Ortiz'])
    expectNames('Songwriter Night ft. Caleb Bethea', ['Caleb Bethea'])
  })

  it('splits lists of names', () => {
    expectNames('Live music with Caleb Bethea, Scott Laudati, and Kyle Kouri', [
      'Caleb Bethea',
      'Scott Laudati',
      'Kyle Kouri',
    ])
    expectNames('Acoustic Set with Ana Ruiz & Tom Hale', ['Ana Ruiz', 'Tom Hale'])
  })

  it('stops at delimiters after the name', () => {
    expectNames('Comedy Night with Dana Wells - Live Taping', ['Dana Wells'])
    expectNames('Cooking Class with Chef Katie Button (Sold Out)', ['Katie Button'])
    expectNames('Open Mic with Rosa Diaz at the Bar', ['Rosa Diaz'])
  })

  it('uses text after a colon', () => {
    expectNames('Friday Sessions: Porch Music w/ Francesca Lia Block', ['Francesca Lia Block'])
  })

  it('extracts both names for in conversation with (any casing)', () => {
    expectNames('Kimberly Blaeser in Conversation with Hillary Smith', [
      'Kimberly Blaeser',
      'Hillary Smith',
    ])
  })

  it('allows internal capitals in name tokens', () => {
    expectNames('Talk with JoAnn McGrory', ['JoAnn McGrory'])
    expectNames('Workshop with DeShawn MacKenzie', ['DeShawn MacKenzie'])
  })

  it('strips role words before names', () => {
    expectNames('Trivia with Host Sam Jones', ['Sam Jones'])
    expectNames('Dance Party with DJ Mike Fields', ['Mike Fields'])
  })

  it('does not treat the event name before "with" as a person', () => {
    expectNames('Open Mic with Friends', [])
    expectNames('Trivia Night', [])
    expectNames('Brunch with Santa Paws', [])
  })

  it('rejects bands, venues and groups', () => {
    expectNames('Saturday Night with The Swamp Band', [])
    expectNames('Holiday Market with Local Makers Collective', [])
    expectNames('Paint and Sip with Starland Studio', [])
  })
})

describe('validateConservativePersonName', () => {
  it('accepts middle initials and hyphenated surnames', () => {
    assert.equal(validateConservativePersonName('Terry J. Benton-Walker'), 'Terry J. Benton-Walker')
    assert.equal(validateConservativePersonName('J. R. Smith'), 'J. R. Smith')
    assert.equal(validateConservativePersonName('Mary-Kate Olsen'), 'Mary-Kate Olsen')
    assert.equal(validateConservativePersonName("Matt O'Hara"), "Matt O'Hara")
  })

  it('rejects single words, all caps and group words', () => {
    assert.equal(validateConservativePersonName('Puppets'), null)
    assert.equal(validateConservativePersonName('CLAW'), null)
    assert.equal(validateConservativePersonName('Morning Yoga'), null)
    assert.equal(validateConservativePersonName('Blue Note Trio'), null)
  })
})
