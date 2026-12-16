import assert from 'node:assert/strict'
import test from 'node:test'
import { authorKey } from './authorNormalize.js'

test('authorKey ignores leading honorifics', () => {
  assert.equal(authorKey('Judge Michelle Manigault Hurley'), authorKey('Michelle Manigault Hurley'))
  assert.equal(authorKey('Dr. Bobby Donaldson'), authorKey('Bobby Donaldson'))
  assert.equal(authorKey('DR Bobby Donaldson'), authorKey('Bobby Donaldson'))
})
