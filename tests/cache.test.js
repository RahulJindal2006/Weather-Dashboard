import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createCache } from '../server/lib/cache.js'

test('a value is loaded once and reused until it expires', async () => {
  let clock = 1000
  let loads = 0
  const cache = createCache({ now: () => clock })
  const load = async () => (loads += 1)
  assert.equal(await cache.get('a', 500, load), 1)
  assert.equal(await cache.get('a', 500, load), 1)
  clock += 499
  assert.equal(await cache.get('a', 500, load), 1)
  clock += 1
  assert.equal(await cache.get('a', 500, load), 2) // expired exactly at its time
  assert.equal(loads, 2)
})

test('two callers asking for the same missing value share one load', async () => {
  let loads = 0
  const cache = createCache()
  const slow = () => new Promise((resolve) => setTimeout(() => resolve((loads += 1)), 20))
  const [a, b, c] = await Promise.all([cache.get('k', 1000, slow), cache.get('k', 1000, slow), cache.get('k', 1000, slow)])
  assert.deepEqual([a, b, c, loads], [1, 1, 1, 1])
})

test('a load that fails is not kept, and the next caller tries again', async () => {
  const cache = createCache()
  let tries = 0
  const flaky = async () => {
    tries += 1
    if (tries === 1) throw new Error('down')
    return 'up'
  }
  await assert.rejects(cache.get('k', 1000, flaky), /down/)
  assert.equal(await cache.get('k', 1000, flaky), 'up')
})

test('when it is full the entry used longest ago is dropped', async () => {
  const cache = createCache({ max: 2 })
  await cache.get('a', 1000, async () => 'A')
  await cache.get('b', 1000, async () => 'B')
  await cache.get('a', 1000, async () => 'again') // touches a, so b is now the oldest
  await cache.get('c', 1000, async () => 'C')
  assert.equal(cache.size, 2)
  assert.equal(cache.peek('a'), 'A')
  assert.equal(cache.peek('b'), undefined)
  assert.equal(cache.peek('c'), 'C')
})

test('an empty list is a value worth keeping', async () => {
  const cache = createCache()
  let loads = 0
  const none = async () => ((loads += 1), [])
  await cache.get('q', 1000, none)
  await cache.get('q', 1000, none)
  assert.equal(loads, 1)
})
