import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

// vercel.json is what the host reads. These are the settings that are easy to break without noticing,
// because nothing on your own computer uses them.

const config = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'))
const everywhere = config.headers.find((rule) => rule.source === '/(.*)')
const headers = Object.fromEntries(everywhere.headers.map(({ key, value }) => [key.toLowerCase(), value]))

test('every request under /api reaches the one function', () => {
  assert.deepEqual(config.rewrites, [{ source: '/api/(.*)', destination: '/api' }])
  assert.equal(config.framework, 'vite')
})

test('the dashboard may be shown inside another page', () => {
  // It is a public page with no accounts, and it is shown inside the project window of a portfolio,
  // whatever address that portfolio has. A rule against framing leaves that window blank, and with
  // nothing to sign in to there is nothing for it to protect. So neither kind of rule is sent.
  assert.equal(headers['x-frame-options'], undefined)
  assert.doesNotMatch(headers['content-security-policy'] ?? '', /frame-ancestors/i)
})

test('the other two protections are still sent', () => {
  assert.equal(headers['x-content-type-options'], 'nosniff')
  assert.equal(headers['referrer-policy'], 'strict-origin-when-cross-origin')
})
