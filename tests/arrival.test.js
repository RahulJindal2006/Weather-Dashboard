import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { getNearby, getWeather } from '../src/api.js'
import { READY, announceReady, isFramed, onShown } from '../src/lib/frame.js'
import { cleanPlace } from '../src/lib/place.js'

// How the page arrives: the first weather is asked for before the page's script has loaded (index.html),
// the script picks those answers up (src/api.js), and a page that shows the dashboard in a frame is told
// when it is drawn and says back when it is on show (src/lib/frame.js).

const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
const earlyScript = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((found) => found[1]).find((code) => code.includes('__early'))
const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

/** Runs index.html's early script as a browser would, and returns what it asked for and what it left. */
async function arrive({ search = '', stored, storage = 'works', near = { place: { name: 'Waterloo', state: '', country: 'CA', lat: 43.46712, lon: -80.51639 } }, fail = [] } = {}) {
  const asked = []
  const window = {}
  const context = {
    window,
    location: { search },
    URLSearchParams,
    isFinite,
    Number,
    Math,
    JSON,
    Error,
    encodeURIComponent,
    localStorage: {
      getItem(key) {
        if (storage === 'refused') throw new Error('Access is denied for this document.')
        return key === 'weather.last' && stored !== undefined ? JSON.stringify(stored) : null
      },
    },
    fetch: async (url) => {
      asked.push(url)
      const bad = fail.some((part) => url.includes(part))
      return { ok: !bad, json: async () => (url.includes('/geo/near') ? near : { asked: url }) }
    },
  }
  vm.runInNewContext(earlyScript, context)
  await flush()
  await flush()
  return { asked, early: window.__early }
}

test('the page asks for its first weather before its script has loaded', async () => {
  assert.ok(earlyScript, 'index.html has the early script')
  assert.ok(page.indexOf('__early') < page.indexOf('src="/src/main.jsx"'), 'and it comes before the page’s own script')

  // nothing in the address and nothing kept: where the visitor roughly is, then the weather there
  const fresh = await arrive()
  assert.deepEqual(fresh.asked, ['/api/geo/near', '/api/weather?lat=43.4671&lon=-80.5164'])
  assert.deepEqual([fresh.early.weather.lat, fresh.early.weather.lon], [43.4671, -80.5164]) // rounded as the page rounds a place
  assert.deepEqual(cleanPlace({ name: 'Waterloo', lat: 43.46712, lon: -80.51639 }).lat, fresh.early.weather.lat)
  assert.deepEqual(await fresh.early.weather.promise, { asked: '/api/weather?lat=43.4671&lon=-80.5164' })

  // the place this browser showed last
  const back = await arrive({ stored: { name: 'Lagos', country: 'NG', lat: 6.4550575, lon: 3.3941795 } })
  assert.deepEqual(back.asked, ['/api/weather?lat=6.4551&lon=3.3942'])
  assert.equal(back.early.near, undefined)

  // the place in the address wins over the one kept
  const linked = await arrive({ search: '?lat=35.6895&lon=139.6917&name=Tokyo', stored: { name: 'Lagos', lat: 6.455, lon: 3.394 } })
  assert.deepEqual(linked.asked, ['/api/weather?lat=35.6895&lon=139.6917'])
})

test('a blank, broken or refused start still asks for something sensible, and never for 0, 0', async () => {
  for (const search of ['?lat=&lon=', '?lat=abc&lon=5', '?lat=91&lon=10']) {
    const { asked } = await arrive({ search })
    assert.deepEqual(asked, ['/api/geo/near', '/api/weather?lat=43.4671&lon=-80.5164'], search)
  }
  for (const stored of [{ lat: null, lon: null }, { name: 'x' }, 7, 'Toronto', { lat: '', lon: '' }]) {
    const { asked } = await arrive({ stored })
    assert.equal(asked[0], '/api/geo/near', JSON.stringify(stored))
    assert.ok(!asked.some((url) => url.includes('lat=0&lon=0')), JSON.stringify(stored))
  }
  // a browser that refuses storage to a page inside another site (the very case a portfolio's window is)
  const refused = await arrive({ storage: 'refused' })
  assert.deepEqual(refused.asked, ['/api/geo/near', '/api/weather?lat=43.4671&lon=-80.5164'])
  // the server cannot say where the visitor is: nothing more is asked, and nothing is thrown
  const nowhere = await arrive({ near: {} })
  assert.deepEqual(nowhere.asked, ['/api/geo/near'])
  assert.equal(nowhere.early.weather, undefined)
  const down = await arrive({ fail: ['/geo/near'] })
  assert.deepEqual(down.asked, ['/api/geo/near'])
  await assert.rejects(down.early.near)
})

/** Runs `run` with `window.__early` set and `fetch` stood in for; returns the paths fetched. */
async function withEarly(early, run) {
  const fetched = []
  const realFetch = globalThis.fetch
  const hadWindow = 'window' in globalThis
  const realWindow = globalThis.window
  globalThis.window = { __early: early }
  globalThis.fetch = async (url) => {
    fetched.push(url)
    return new Response(JSON.stringify({ from: 'asked again', url }), { status: 200, headers: { 'content-type': 'application/json' } })
  }
  try {
    await run(fetched)
  } finally {
    globalThis.fetch = realFetch
    if (hadWindow) globalThis.window = realWindow
    else delete globalThis.window
  }
}

const waterloo = { name: 'Waterloo', lat: 43.4671, lon: -80.5164 }

test('the page’s script uses the weather that was asked for early, once, and only for the same place', async () => {
  await withEarly({ weather: { lat: 43.4671, lon: -80.5164, promise: Promise.resolve({ from: 'early' }) } }, async (fetched) => {
    assert.deepEqual(await getWeather(waterloo), { from: 'early' })
    assert.deepEqual(fetched, [])
    assert.equal((await getWeather(waterloo)).from, 'asked again') // the early answer is used once
    assert.deepEqual(fetched, ['/api/weather?lat=43.4671&lon=-80.5164'])
  })
  await withEarly({ weather: { lat: 43.4671, lon: -80.5164, promise: Promise.resolve({ from: 'early' }) } }, async (fetched) => {
    assert.equal((await getWeather({ name: 'Lagos', lat: 6.4551, lon: 3.3942 })).from, 'asked again') // another place: asked for itself
    assert.deepEqual(fetched, ['/api/weather?lat=6.4551&lon=3.3942'])
  })
})

test('an early request that failed is asked again the usual way, so a failure is described the usual way', async () => {
  const failed = Promise.reject(new Error('refused'))
  failed.catch(() => {})
  await withEarly({ weather: { lat: 43.4671, lon: -80.5164, promise: failed }, near: Promise.reject(new Error('refused')) }, async (fetched) => {
    assert.equal((await getWeather(waterloo)).from, 'asked again')
    assert.equal((await getNearby()).from, 'asked again')
    assert.deepEqual(fetched, ['/api/weather?lat=43.4671&lon=-80.5164', '/api/geo/near'])
  })
})

test('an early answer is refused once the page has moved on to another place', async () => {
  let arrive
  const slow = new Promise((resolve) => (arrive = resolve))
  await withEarly({ weather: { lat: 43.4671, lon: -80.5164, promise: slow }, near: Promise.resolve({ place: waterloo }) }, async (fetched) => {
    const controller = new AbortController()
    const wanted = getWeather(waterloo, controller.signal)
    controller.abort() // the visitor chose another place before the first weather arrived
    arrive({ from: 'early' })
    await assert.rejects(wanted, { name: 'AbortError' })
    assert.deepEqual(fetched, []) // and it is not asked for again
    const gone = new AbortController()
    gone.abort()
    await assert.rejects(getNearby(gone.signal), { name: 'AbortError' })
    assert.deepEqual(fetched, [])
  })
  await withEarly({ near: Promise.resolve({ place: waterloo }) }, async () => {
    assert.deepEqual(await getNearby(new AbortController().signal), { place: waterloo })
  })
})

test('without anything asked early (or without a window at all) the script asks for itself', async () => {
  await withEarly(undefined, async (fetched) => {
    assert.equal((await getWeather(waterloo)).from, 'asked again')
    assert.equal((await getNearby()).from, 'asked again')
    assert.equal(fetched.length, 2)
  })
})

test('a page is in a frame when it has a parent that is not itself', () => {
  const alone = {}
  alone.parent = alone
  assert.equal(isFramed(alone), false)
  assert.equal(isFramed({}), false)
  assert.equal(isFramed({ parent: {} }), true)
  const secretive = Object.defineProperty({}, 'parent', {
    get() {
      throw new Error('not for you')
    },
  })
  assert.equal(isFramed(secretive), true) // a browser that will not say has put the page in a frame
})

test('the page around the dashboard is told it is drawn once, however often it is asked', () => {
  const heard = []
  const view = { parent: { postMessage: (message, origin) => heard.push([message, origin]) } }
  assert.equal(announceReady(view), true)
  assert.equal(announceReady(view), true)
  assert.deepEqual(heard, [[READY, '*']])
  // a refusal is not remembered as having been told
  let refuse = true
  const fussy = {
    parent: {
      postMessage: (message) => {
        if (refuse) throw new Error('refused')
        heard.push([message, 'later'])
      },
    },
  }
  assert.equal(announceReady(fussy), false)
  refuse = false
  assert.equal(announceReady(fussy), true)
  assert.deepEqual(heard[1], [READY, 'later'])
})

test('only the page around the dashboard can say whether it is on show', () => {
  const listeners = []
  const parent = {}
  const view = { parent, addEventListener: (type, fn) => listeners.push([type, fn]), removeEventListener: (type, fn) => listeners.splice(listeners.findIndex((entry) => entry[1] === fn), 1) }
  const said = []
  const stop = onShown((shown) => said.push(shown), view)
  assert.equal(listeners.length, 1)
  assert.equal(listeners[0][0], 'message')
  const hear = (data, source = parent) => listeners[0]?.[1]({ data, source })

  hear({ app: 'weather-dashboard', shown: false })
  hear({ app: 'weather-dashboard', shown: true })
  assert.deepEqual(said, [false, true])

  hear({ app: 'weather-dashboard', shown: false }, {}) // some other window
  hear({ app: 'weather-dashboard', shown: false }, view) // the dashboard itself
  hear({ app: 'something-else', shown: false })
  hear({ app: 'weather-dashboard', shown: 'no' })
  hear({ app: 'weather-dashboard', state: 'ready' })
  hear(null)
  hear('shown')
  assert.deepEqual(said, [false, true])

  stop()
  assert.equal(listeners.length, 0)
})
