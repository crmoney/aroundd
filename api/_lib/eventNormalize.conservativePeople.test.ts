import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { conservativePeopleFromTitle, validateConservativePersonName } from './eventNormalize.js'

function expectNames(title: string, expected: string[], options?: { eventType?: string }): void {
  const actual = conservativePeopleFromTitle(title, options)
  assert.deepEqual(
    actual,
    expected,
    `Title: ${JSON.stringify(title)}\nExpected: ${JSON.stringify(expected)}\nActual:   ${JSON.stringify(actual)}`,
  )
}

describe('conservativePeopleFromTitle', () => {
  it('rejects puppet / promo / locals-style titles', () => {
    expectNames('Storyhour with Puppets', [])
    expectNames('Indigenous Conflict In Early America // Presented with CLAW', [])
    expectNames('Weekends with Locals: Joseph Swann', [])
  })

  it('extracts paired and listed names after markers', () => {
    expectNames('SOLD OUT: Rachel Maddow with Kara Swisher - Department of Fate', [
      'Rachel Maddow',
      'Kara Swisher',
    ])
    expectNames('Book Talk and Signing with author Tammy Greenwood', ['Tammy Greenwood'])
    expectNames('Reading + Signing with Caleb Bethea, Scott Laudati, and Kyle Kouri', [
      'Caleb Bethea',
      'Scott Laudati',
      'Kyle Kouri',
    ])
    expectNames(
      'Fall Sweat — Queer Erotica Writing Workshop with Christian Pan — “The Forbidden” Edition',
      ['Christian Pan'],
    )
    expectNames('Mark Danner with Adam Hochschild - Crossing the Rubicon', [
      'Mark Danner',
      'Adam Hochschild',
    ])
  })

  it('uses text after a colon for markers and leading author when appropriate', () => {
    expectNames('Lit Angels: Morning Writing w/ Francesca Lia Block', ['Francesca Lia Block'])
    expectNames('Schneider K. Rancy: Beyond the Baths of Stars w/ Julia Kornberg', [
      'Schneider K. Rancy',
      'Julia Kornberg',
    ])
  })

  it('rejects venue/org-style with phrases and single-name promos', () => {
    expectNames('Quarterly Reads with Gina & Casey', [])
    expectNames('Fractured Fables with Yippee Skippy Puppet Theater', [])
    expectNames('Holiday Shopping Night with Larchmont Village Wine & Cheese', [])
    expectNames(
      'M.P. Woodward: THE COLDEST WAR (A JACK RYAN NOVEL) with Commander Carlton "MEL" Blount',
      [],
    )
  })

  it('extracts trailing names without a book-title dash', () => {
    expectNames('Books Over Drinks with Jeff Zentner', ['Jeff Zentner'])
    expectNames('Sit Down Supper with Katie Button', ['Katie Button'])
  })

  it('extracts leading and trailing names when a book-title dash follows', () => {
    expectNames("Nigel Ng with Chef Martin Yan - Don't Mess Up Your Rice", ['Nigel Ng', 'Martin Yan'])
    expectNames("Greg Gaar with Jay Blakesberg - Greg Gaar's San Francisco Street Scenes", [
      'Greg Gaar',
      'Jay Blakesberg',
    ])
  })

  it('extracts both names for in conversation with (any casing)', () => {
    expectNames('Kimberly Blaeser in Conversation with Hillary Smith', [
      'Kimberly Blaeser',
      'Hillary Smith',
    ])
  })

  it('allows internal capitals in name tokens', () => {
    expectNames('Author talk with JoAnn McGrory', ['JoAnn McGrory'])
    expectNames('Reading with DeShawn MacKenzie', ['DeShawn MacKenzie'])
  })

  it('extracts author after book-title colon and by', () => {
    expectNames('Book Launch: Drakon King by Terry J. Benton-Walker', ['Terry J. Benton-Walker'])
  })

  it('extracts leading author before colon for launch and caps-book patterns', () => {
    expectNames('Janet Skeslien Charles: MOONLIGHT IN ODESSA with Rachel McMillan', [
      'Janet Skeslien Charles',
      'Rachel McMillan',
    ])
    expectNames('David Baldacci Book Launch: ALL IN with Patricia Cornwell', [
      'David Baldacci',
      'Patricia Cornwell',
    ])
    expectNames("Matt O'Hara Book Launch: THE FLYING DEATH with Gary Robbins", [
      "Matt O'Hara",
      'Gary Robbins',
    ])
    expectNames('Sophia Veltfort: This Vital Absence w/ Lily Akerman', ['Sophia Veltfort', 'Lily Akerman'])
    expectNames('Kimarley Henry Book Discussion and Signing with Simeon Frank', [
      'Kimarley Henry',
      'Simeon Frank',
    ])
  })

  it('skips book-title colon prefixes but keeps in-conversation names after colon', () => {
    expectNames('What Kind of Mother: Judy Sandler in Conversation with Annabelle Gurwitch', [
      'Judy Sandler',
      'Annabelle Gurwitch',
    ])
    expectNames('Disrupters at the Gate: Jeffrey I. Cole in Conversation with Rica Rodman', [
      'Jeffrey I. Cole',
      'Rica Rodman',
    ])
  })

  it('collects multiple person markers in one title', () => {
    expectNames(
      'The Shared Life of Egan and Lucian: Rose Smith in Conversation with Kevin Kwan, with a Reading by Wendie Malick',
      ['Rose Smith', 'Kevin Kwan', 'Wendie Malick'],
    )
  })

  it('skips by-author extraction for book clubs and reading groups', () => {
    expectNames('Fiction Book Group: My Friends by Fredrik Backman', [])
    expectNames('Tuesday Book Club: The Women by Kristin Hannah', [])
    expectNames('Monthly Reading Group: Hamnet by Maggie O\'Farrell', [], { eventType: 'book_club' })
  })

  it('strips guest and editor role words before names', () => {
    expectNames('Fun and Games with Connections Editor Wyna Liu', ['Wyna Liu'])
    expectNames('Virtual Book Launch with Guest Patricia Cornwell', ['Patricia Cornwell'])
  })

  it('rejects santa / holiday character names', () => {
    expectNames('Holiday Dog Party with Santa Paws', [])
  })
})

describe('validateConservativePersonName', () => {
  it('accepts middle initials and hyphenated surnames', () => {
    assert.equal(validateConservativePersonName('Terry J. Benton-Walker'), 'Terry J. Benton-Walker')
    assert.equal(validateConservativePersonName('J. R. Smith'), 'J. R. Smith')
    assert.equal(validateConservativePersonName('Mary-Kate Olsen'), 'Mary-Kate Olsen')
    assert.equal(validateConservativePersonName("Matt O'Hara"), "Matt O'Hara")
  })

  it('rejects promo, puppet, and venue-style tokens', () => {
    assert.equal(validateConservativePersonName('Morning Writing'), null)
    assert.equal(validateConservativePersonName('Puppets'), null)
    assert.equal(validateConservativePersonName('CLAW'), null)
    assert.equal(validateConservativePersonName('Quarterly Reads'), null)
  })
})
