import assert from 'node:assert/strict'
import { test } from 'node:test'
import { HttpError } from '../server/lib/errors.js'
import { MAX_PLACES } from '../server/stores/shape.js'
import { OFFSET } from './support/fixtures.js'
import { DEVICE, OTHER_DEVICE, fakeNominatim, fakeOpenWeather, withApi } from './support/serve.js'

// The API as a browser meets it: real HTTP against the real Express app, with stand-ins only for
// OpenWeather, the OpenStreetMap search and the database.

const mine = { 'x-device-id': DEVICE }
const TORONTO = { name: 'Toronto', state: 'Ontario', country: 'CA', lat: 43.6532, lon: -79.3832 }
const MIAMI = { name: 'Miami', state: 'Florida', country: 'US', lat: 25.7617, lon: -80.1918 }

// ── Health ──────────────────────────────────────────────────────────────────
test('health says what is set up without giving anything away', async () => {
  await withApi({}, async (call) => {
    const { status, json, text, headers } = await call('/api/health')
    assert.equal(status, 200)
    assert.deepEqual(json, { ok: true, weather: 'configured', database: 'ok', sample: false })
    assert.ok(!text.includes('test-key'))
    assert.equal(headers.get('cache-control'), 'no-store')
    assert.equal(headers.get('x-powered-by'), null)
    assert.equal(headers.get('x-content-type-options'), 'nosniff')
  })
})

test('health reports a missing key and a missing database as that', async () => {
  await withApi({ env: { OPENWEATHER_API_KEY: '', PLACES_STORE: '' }, store: undefined }, async (call) => {
    // no MONGODB_URI is set, so the real MongoDB store answers "not configured" without connecting
    const { json } = await call('/api/health')
    assert.equal(json.weather, 'not_configured')
    assert.equal(json.database, 'not_configured')
  })
})

test('health reports a database that cannot be reached as unavailable', async () => {
  const broken = { ping: async () => { throw new Error('connect ECONNREFUSED') } }
  await withApi({ store: broken }, async (call) => {
    assert.equal((await call('/api/health')).json.database, 'unavailable')
  })
})

// ── Weather ─────────────────────────────────────────────────────────────────
test('weather for a point is one bundle: now, the hours, the days and the air', async () => {
  await withApi({}, async (call) => {
    const { status, json, headers } = await call('/api/weather?lat=43.6532&lon=-79.3832')
    assert.equal(status, 200)
    assert.deepEqual(json.place, { name: 'Toronto', country: 'CA', lat: 43.653, lon: -79.383, utcOffset: OFFSET })
    assert.equal(json.now.temp, 5.3)
    assert.equal(json.hours.length, 40)
    assert.equal(json.days.length, 5)
    assert.equal(json.air.name, 'Fair')
    assert.equal(json.sample, false)
    assert.match(headers.get('cache-control'), /s-maxage=300/)
  })
})

test('a second request for the same place costs OpenWeather nothing', async () => {
  const openWeather = fakeOpenWeather()
  await withApi({ openWeather }, async (call) => {
    await call('/api/weather?lat=43.6532&lon=-79.3832')
    await call('/api/weather?lat=43.6532&lon=-79.3832')
    await call('/api/weather?lat=43.65318&lon=-79.38322') // a few metres away: the same answer will do
    assert.deepEqual([openWeather.calls.current, openWeather.calls.forecast, openWeather.calls.air], [1, 1, 1])
    await call('/api/weather?lat=25.7617&lon=-80.1918')
    assert.equal(openWeather.calls.forecast, 2)
  })
})

test('the dashboard still loads when air quality cannot be fetched', async () => {
  const openWeather = fakeOpenWeather({ air: async () => { throw new HttpError(502, 'weather_unavailable', 'down') } })
  await withApi({ openWeather }, async (call) => {
    const { status, json } = await call('/api/weather?lat=43.65&lon=-79.38')
    assert.equal(status, 200)
    assert.equal(json.air, null)
    assert.equal(json.now.temp, 5.3)
  })
})

test('coordinates that are missing, not numbers or off the map are refused', async () => {
  const openWeather = fakeOpenWeather()
  await withApi({ openWeather }, async (call) => {
    for (const query of ['', '?lat=43', '?lat=abc&lon=1', '?lat=91&lon=0', '?lat=0&lon=181', '?lat=&lon=', '?lat=1&lat=2&lon=3', '?lat=Infinity&lon=0']) {
      const { status, json } = await call('/api/weather' + query)
      assert.equal(status, 400, query)
      assert.equal(json.error.code, 'bad_coordinates', query)
    }
    assert.equal(openWeather.calls.current, 0)
  })
})

test('failures from OpenWeather reach the page as a code and a sentence, and are not cached', async () => {
  let down = true
  const openWeather = fakeOpenWeather({
    current: async () => {
      if (down) throw new HttpError(502, 'weather_key_rejected', 'OpenWeather did not accept the server’s API key.')
      return (await import('./support/fixtures.js')).current()
    },
  })
  await withApi({ openWeather }, async (call) => {
    const refused = await call('/api/weather?lat=43.65&lon=-79.38')
    assert.equal(refused.status, 502)
    assert.equal(refused.json.error.code, 'weather_key_rejected')
    assert.equal(refused.headers.get('cache-control'), null) // an error must not be kept by the edge
    down = false
    assert.equal((await call('/api/weather?lat=43.65&lon=-79.38')).status, 200)
  })
})

test('a place with no weather data is a 404', async () => {
  await withApi({ openWeather: fakeOpenWeather({ forecast: async () => null }) }, async (call) => {
    const { status, json } = await call('/api/weather?lat=0&lon=0')
    assert.equal(status, 404)
    assert.equal(json.error.code, 'no_weather')
  })
})

test('a glance covers several places in one request and shares the cache', async () => {
  const openWeather = fakeOpenWeather()
  await withApi({ openWeather }, async (call) => {
    await call('/api/weather?lat=43.6532&lon=-79.3832')
    const { status, json } = await call('/api/weather/glance?at=43.6532,-79.3832;25.7617,-80.1918')
    assert.equal(status, 200)
    assert.equal(json.glances.length, 2)
    assert.deepEqual(Object.keys(json.glances[0]).sort(), ['condition', 'lat', 'lon', 'ok', 'temp', 'time', 'utcOffset'])
    assert.equal(json.glances[0].temp, 5.3)
    assert.equal(openWeather.calls.current, 2) // Toronto was already known from the dashboard
    assert.equal(openWeather.calls.forecast, 1)
  })
})

test('one place failing leaves a gap in a glance; all of them failing is an error', async () => {
  let n = 0
  const openWeather = fakeOpenWeather({ current: async () => { n += 1; if (n === 2) throw new HttpError(502, 'weather_unavailable', 'down'); return (await import('./support/fixtures.js')).current() } })
  await withApi({ openWeather }, async (call) => {
    const { json } = await call('/api/weather/glance?at=1,1;2,2;3,3')
    assert.deepEqual(json.glances.map((g) => g.ok), [true, false, true])
  })
  await withApi({ openWeather: fakeOpenWeather({ current: async () => { throw new HttpError(503, 'weather_not_configured', 'no key') } }) }, async (call) => {
    const { status, json } = await call('/api/weather/glance?at=1,1;2,2')
    assert.equal(status, 503)
    assert.equal(json.error.code, 'weather_not_configured')
  })
})

test('a glance refuses no points, too many points and malformed points', async () => {
  await withApi({}, async (call) => {
    const many = Array.from({ length: 13 }, (_, i) => `${i},${i}`).join(';')
    for (const at of ['', many, '1,2,3', 'x,y', '1']) {
      const { status } = await call('/api/weather/glance?at=' + encodeURIComponent(at))
      assert.equal(status, 400, at)
    }
  })
})

// ── Finding places ──────────────────────────────────────────────────────────
test('suggestions come from OpenWeather alone', async () => {
  const openWeather = fakeOpenWeather()
  const nominatim = fakeNominatim([{ lat: '1', lon: '2', name: 'Should not be asked' }])
  await withApi({ openWeather, nominatim }, async (call) => {
    const { json } = await call('/api/geo/search?q=tor')
    assert.deepEqual(json.places, [{ name: 'Toronto', state: 'Ontario', country: 'CA', lat: 43.6535, lon: -79.3839 }])
    assert.equal(json.source, 'openweather')
    const none = await call('/api/geo/search?q=cn+tower')
    assert.deepEqual(none.json.places, [])
    assert.equal(nominatim.calls, 0) // typing never reaches OpenStreetMap
  })
})

test('a submitted search that OpenWeather cannot place falls back to OpenStreetMap, once', async () => {
  const openWeather = fakeOpenWeather()
  const nominatim = fakeNominatim([{ lat: '43.6426', lon: '-79.3871', name: 'CN Tower', address: { city: 'Toronto', state: 'Ontario', country_code: 'ca' } }])
  await withApi({ openWeather, nominatim }, async (call) => {
    const { json } = await call('/api/geo/search?q=CN+Tower&full=1')
    assert.deepEqual(json.places, [{ name: 'CN Tower', state: 'Toronto', country: 'CA', lat: 43.6426, lon: -79.3871 }])
    assert.equal(json.source, 'openstreetmap')
    await call('/api/geo/search?q=cn+tower&full=1') // the same search in other capitals is answered from the cache
    assert.equal(nominatim.calls, 1)
    assert.equal(openWeather.calls.direct, 1)
    await call('/api/geo/search?q=tor&full=1') // found by OpenWeather: OpenStreetMap is not asked
    assert.equal(nominatim.calls, 1)
  })
})

test('a search needs between 2 and 80 characters', async () => {
  await withApi({}, async (call) => {
    for (const q of ['', 't', ' ', 'x'.repeat(81)]) {
      const { status, json } = await call('/api/geo/search?q=' + encodeURIComponent(q))
      assert.equal(status, 400, JSON.stringify(q))
      assert.equal(json.error.code, 'bad_query')
    }
  })
})

test('a point is named after the nearest place and keeps its own coordinates', async () => {
  await withApi({}, async (call) => {
    const { json } = await call('/api/geo/reverse?lat=43.70012&lon=-79.41234')
    assert.deepEqual(json.place, { name: 'Toronto', state: 'Ontario', country: 'CA', lat: 43.7, lon: -79.412 })
  })
  await withApi({ openWeather: fakeOpenWeather({ reverse: async () => [] }) }, async (call) => {
    assert.equal((await call('/api/geo/reverse?lat=0&lon=-150')).json.place, null) // the middle of the ocean has no name
  })
})

test('the visitor’s rough location comes from the host’s headers and is never cached', async () => {
  await withApi({}, async (call) => {
    const near = await call('/api/geo/near', { headers: { 'x-vercel-ip-city': 'S%C3%A3o%20Paulo', 'x-vercel-ip-country': 'BR', 'x-vercel-ip-latitude': '-23.5477', 'x-vercel-ip-longitude': '-46.6361' } })
    assert.deepEqual(near.json.place, { name: 'São Paulo', state: '', country: 'BR', lat: -23.548, lon: -46.636 })
    assert.equal(near.headers.get('cache-control'), 'private, no-store')
    assert.equal((await call('/api/geo/near')).json.place, null) // off Vercel there are no such headers
    assert.equal((await call('/api/geo/near', { headers: { 'x-vercel-ip-city': '%E0%A4%A', 'x-vercel-ip-latitude': '1', 'x-vercel-ip-longitude': '1' } })).json.place, null) // a name that cannot be decoded
    assert.equal((await call('/api/geo/near', { headers: { 'x-vercel-ip-city': 'X', 'x-vercel-ip-latitude': '999', 'x-vercel-ip-longitude': '1' } })).json.place, null)
  })
})

// ── Saved places: create, read, update, delete ─────────────────────────────
test('a browser can save a place, read it back, relabel it and delete it', async () => {
  await withApi({}, async (call) => {
    assert.deepEqual((await call('/api/places', { headers: mine })).json, { places: [] })

    const made = await call('/api/places', { method: 'POST', headers: mine, body: TORONTO })
    assert.equal(made.status, 201)
    const { id } = made.json.place
    assert.match(id, /^[0-9a-f]{24}$/)
    assert.deepEqual({ ...made.json.place, id: 0, createdAt: 0, updatedAt: 0 }, { ...TORONTO, id: 0, label: '', createdAt: 0, updatedAt: 0 })
    assert.ok(!('deviceId' in made.json.place) && !('key' in made.json.place)) // nothing internal leaves the server

    const listed = await call('/api/places', { headers: mine })
    assert.deepEqual(listed.json.places.map((place) => place.name), ['Toronto'])
    assert.equal(listed.headers.get('cache-control'), 'private, no-store')

    const renamed = await call(`/api/places/${id}`, { method: 'PATCH', headers: mine, body: { label: '  Home  ' } })
    assert.equal(renamed.status, 200)
    assert.equal(renamed.json.place.label, 'Home')
    assert.equal(renamed.json.place.name, 'Toronto') // the place keeps its own name underneath

    const cleared = await call(`/api/places/${id}`, { method: 'PATCH', headers: mine, body: { label: '' } })
    assert.equal(cleared.json.place.label, '')

    const removed = await call(`/api/places/${id}`, { method: 'DELETE', headers: mine })
    assert.equal(removed.status, 204)
    assert.equal(removed.text, '')
    assert.deepEqual((await call('/api/places', { headers: mine })).json.places, [])
    assert.equal((await call(`/api/places/${id}`, { method: 'DELETE', headers: mine })).status, 404) // already gone
  })
})

test('places are listed in the order they were saved', async () => {
  await withApi({}, async (call) => {
    await call('/api/places', { method: 'POST', headers: mine, body: TORONTO })
    await call('/api/places', { method: 'POST', headers: mine, body: MIAMI })
    assert.deepEqual((await call('/api/places', { headers: mine })).json.places.map((place) => place.name), ['Toronto', 'Miami'])
  })
})

test('the same place cannot be saved twice by one browser', async () => {
  await withApi({}, async (call) => {
    await call('/api/places', { method: 'POST', headers: mine, body: TORONTO })
    const again = await call('/api/places', { method: 'POST', headers: mine, body: { ...TORONTO, lat: 43.6541, name: 'Toronto again' } }) // a hundred metres away
    assert.equal(again.status, 409)
    assert.equal(again.json.error.code, 'already_saved')
    assert.equal((await call('/api/places', { headers: mine })).json.places.length, 1)
  })
})

test(`a browser can save ${MAX_PLACES} places and no more`, async () => {
  await withApi({}, async (call) => {
    for (let i = 0; i < MAX_PLACES; i += 1) {
      const { status } = await call('/api/places', { method: 'POST', headers: mine, body: { name: `Place ${i}`, lat: i, lon: i } })
      assert.equal(status, 201)
    }
    const over = await call('/api/places', { method: 'POST', headers: mine, body: { name: 'One too many', lat: 50, lon: 50 } })
    assert.equal(over.status, 409)
    assert.equal(over.json.error.code, 'too_many_places')
    assert.match(over.json.error.message, new RegExp(String(MAX_PLACES)))
  })
})

test('one browser never sees or changes another’s places', async () => {
  await withApi({}, async (call) => {
    const { id } = (await call('/api/places', { method: 'POST', headers: mine, body: TORONTO })).json.place
    const theirs = { 'x-device-id': OTHER_DEVICE }
    assert.deepEqual((await call('/api/places', { headers: theirs })).json.places, [])
    assert.equal((await call(`/api/places/${id}`, { method: 'PATCH', headers: theirs, body: { label: 'Mine now' } })).status, 404)
    assert.equal((await call(`/api/places/${id}`, { method: 'DELETE', headers: theirs })).status, 404)
    assert.equal((await call('/api/places', { method: 'POST', headers: theirs, body: TORONTO })).status, 201) // each may save the same city
    const still = (await call('/api/places', { headers: mine })).json.places
    assert.equal(still.length, 1)
    assert.equal(still[0].label, '')
  })
})

test('every places request must say which browser it is from', async () => {
  await withApi({}, async (call) => {
    for (const headers of [{}, { 'x-device-id': 'me' }, { 'x-device-id': '12345678-1234-1234-1234-1234567890ab-extra' }]) {
      for (const [path, method] of [['/api/places', 'GET'], ['/api/places', 'POST'], ['/api/places/0123456789abcdef01234567', 'PATCH'], ['/api/places/0123456789abcdef01234567', 'DELETE']]) {
        const { status, json } = await call(path, { method, headers, body: method === 'GET' || method === 'DELETE' ? undefined : TORONTO })
        assert.equal(status, 400, `${method} ${path}`)
        assert.equal(json.error.code, 'bad_device')
      }
    }
  })
})

test('a place to save is checked field by field', async () => {
  await withApi({}, async (call) => {
    const bad = [
      {},
      { ...TORONTO, name: '' },
      { ...TORONTO, name: '   ' },
      { ...TORONTO, name: 'x'.repeat(81) },
      { ...TORONTO, name: 42 },
      { ...TORONTO, state: ['Ontario'] },
      { ...TORONTO, country: 'Canada' },
      { ...TORONTO, country: 'C1' },
      [TORONTO],
    ]
    for (const body of bad) {
      const { status, json } = await call('/api/places', { method: 'POST', headers: mine, body })
      assert.equal(status, 400, JSON.stringify(body).slice(0, 60))
      assert.equal(json.error.code, 'bad_place')
    }
    for (const body of [{ ...TORONTO, lat: 'north' }, { ...TORONTO, lon: 200 }, { name: 'No coordinates' }]) {
      assert.equal((await call('/api/places', { method: 'POST', headers: mine, body })).json.error.code, 'bad_coordinates')
    }
    assert.deepEqual((await call('/api/places', { headers: mine })).json.places, []) // nothing slipped through
  })
})

test('what is saved is tidied: trimmed, control characters out, country in capitals, fields it did not ask for dropped', async () => {
  await withApi({}, async (call) => {
    const { json } = await call('/api/places', { method: 'POST', headers: mine, body: { name: '  São\tPaulo \u0007 ', country: 'br', lat: '-23.55052', lon: -46.633308, deviceId: 'someone-else', label: 'sneaky', _id: 'x' } })
    assert.equal(json.place.name, 'São Paulo')
    assert.equal(json.place.country, 'BR')
    assert.equal(json.place.state, '')
    assert.equal(json.place.lat, -23.5505)
    assert.equal(json.place.lon, -46.6333)
    assert.equal(json.place.label, '') // a label is only set by renaming
  })
})

test('a label is at most 40 characters of text, and an id must look like one', async () => {
  await withApi({}, async (call) => {
    const { id } = (await call('/api/places', { method: 'POST', headers: mine, body: TORONTO })).json.place
    for (const body of [{ label: 'x'.repeat(41) }, { label: 7 }, {}, { label: null }]) {
      const { status, json } = await call(`/api/places/${id}`, { method: 'PATCH', headers: mine, body })
      assert.equal(status, 400)
      assert.equal(json.error.code, 'bad_label')
    }
    assert.equal((await call(`/api/places/${id}`, { method: 'PATCH', headers: mine, body: { label: 'x'.repeat(40) } })).status, 200)
    for (const wrong of ['1', 'not-an-id', '0123456789abcdef0123456g', '../places']) {
      assert.equal((await call(`/api/places/${encodeURIComponent(wrong)}`, { method: 'DELETE', headers: mine })).json.error.code, 'bad_id')
    }
    assert.equal((await call('/api/places/0123456789abcdef01234567', { method: 'PATCH', headers: mine, body: { label: 'x' } })).json.error.code, 'no_such_place')
  })
})

test('when the database is down, saved places say so and the weather still works', async () => {
  const down = () => { throw new HttpError(503, 'database_unavailable', 'The database could not be reached.') }
  const store = { ping: async () => down(), list: async () => down(), create: async () => down(), rename: async () => down(), remove: async () => down() }
  await withApi({ store }, async (call) => {
    const listed = await call('/api/places', { headers: mine })
    assert.equal(listed.status, 503)
    assert.equal(listed.json.error.code, 'database_unavailable')
    assert.equal((await call('/api/places', { method: 'POST', headers: mine, body: TORONTO })).status, 503)
    assert.equal((await call('/api/weather?lat=43.65&lon=-79.38')).status, 200)
  })
})

// ── The edges ───────────────────────────────────────────────────────────────
test('a body that is not JSON, or is too large, is refused in words', async () => {
  await withApi({}, async (call) => {
    const broken = await call('/api/places', { method: 'POST', headers: mine, raw: '{not json' })
    assert.equal(broken.status, 400)
    assert.equal(broken.json.error.code, 'invalid_json')
    const huge = await call('/api/places', { method: 'POST', headers: mine, raw: JSON.stringify({ name: 'x'.repeat(20000) }) })
    assert.equal(huge.status, 413)
    assert.equal(huge.json.error.code, 'too_large')
  })
})

test('an address that does not exist is a JSON 404', async () => {
  await withApi({}, async (call) => {
    for (const [path, method] of [['/api/nope', 'GET'], ['/api', 'GET'], ['/api/weather', 'POST'], ['/api/places/0123456789abcdef01234567', 'GET']]) {
      const { status, json } = await call(path, { method })
      assert.equal(status, 404, `${method} ${path}`)
      assert.equal(json.error.code, 'not_found')
    }
  })
})

test('an unexpected failure is a plain 500 with no detail, and the detail goes to the log', async () => {
  const logged = []
  const openWeather = fakeOpenWeather({ current: async () => { throw new TypeError('secret internals at /srv/app.js:12') } })
  await withApi({ openWeather, log: (line) => logged.push(line) }, async (call) => {
    const { status, json, text } = await call('/api/weather?lat=1&lon=2')
    assert.equal(status, 500)
    assert.deepEqual(json, { error: { code: 'server_error', message: 'Something went wrong on the server.' } })
    assert.ok(!text.includes('secret internals'))
    assert.equal(logged.length, 1)
    assert.match(logged[0], /GET \/api\/weather: TypeError: secret internals/)
  })
})

test('a browser that asks too fast is told to slow down, with how long to wait', async () => {
  await withApi({}, async (call) => {
    let last
    for (let i = 0; i < 31; i += 1) last = await call('/api/places', { method: 'POST', headers: mine, body: { name: `P${i}`, lat: 'x', lon: 0 } }) // every one is refused as invalid; the limit still counts them
    assert.equal(last.status, 429)
    assert.equal(last.json.error.code, 'slow_down')
    assert.ok(Number(last.headers.get('retry-after')) >= 1)
    assert.equal((await call('/api/places', { headers: mine })).status, 200) // reading is not held back by the limit on writing
  })
})

test('another site may call the API only when it is named in ALLOWED_ORIGINS', async () => {
  await withApi({ env: { ALLOWED_ORIGINS: 'https://weather.example.com' } }, async (call) => {
    const allowed = await call('/api/health', { headers: { origin: 'https://weather.example.com' } })
    assert.equal(allowed.headers.get('access-control-allow-origin'), 'https://weather.example.com')
    assert.equal((await call('/api/health', { headers: { origin: 'https://evil.example.com' } })).headers.get('access-control-allow-origin'), null)
    const preflight = await call('/api/places', { method: 'OPTIONS', headers: { origin: 'https://weather.example.com', 'access-control-request-method': 'POST' } })
    assert.equal(preflight.status, 204)
    assert.match(preflight.headers.get('access-control-allow-headers'), /X-Device-Id/)
  })
  await withApi({}, async (call) => {
    assert.equal((await call('/api/health', { headers: { origin: 'https://weather.example.com' } })).headers.get('access-control-allow-origin'), null)
  })
})
