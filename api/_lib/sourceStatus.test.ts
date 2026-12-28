import assert from 'node:assert/strict'
import { test } from 'node:test'
import { friendlySourceStatus, isHealthySourceStatus } from './sourceStatus.js'
import { CheckTimeoutError, checkOutcome, withHardStop } from './checkNow.js'

test('friendlySourceStatus explains blocked sites and timeouts', () => {
  assert.equal(friendlySourceStatus('http_403'), 'This site blocks automatic reading. Use Quick Add instead.')
  assert.equal(friendlySourceStatus('http_401'), 'This site blocks automatic reading. Use Quick Add instead.')
  assert.equal(friendlySourceStatus('timeout'), 'Took too long. Try again later.')
  assert.equal(friendlySourceStatus('http_404'), 'Page not found. Check the URL.')
  assert.match(friendlySourceStatus('http_503'), /HTTP 503/)
  assert.match(friendlySourceStatus('http_418'), /HTTP 418/)
  assert.equal(friendlySourceStatus('something_new'), 'The check failed. Try again later.')
  assert.equal(friendlySourceStatus(null), 'Not checked yet.')
})

test('healthy statuses', () => {
  assert.equal(isHealthySourceStatus('ok'), true)
  assert.equal(isHealthySourceStatus('no_events_found'), true)
  assert.equal(isHealthySourceStatus('http_403'), false)
  assert.equal(checkOutcome('http_403', 'http_status=403').ok, false)
})

test('withHardStop returns the result when work finishes in time', async () => {
  assert.equal(await withHardStop(Promise.resolve(7), 1_000), 7)
})

test('withHardStop rejects with CheckTimeoutError when work runs long', async () => {
  const slow = new Promise((resolve) => setTimeout(resolve, 200))
  await assert.rejects(withHardStop(slow, 10), CheckTimeoutError)
})
