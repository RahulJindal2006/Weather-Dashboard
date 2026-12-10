import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readConfig, dbNameFromUri } from '../server/config.js'
import { createNominatim } from '../server/lib/nominatim.js'
import { createOpenWeather } from '../server/lib/openweather.js'

const KEY = 'k-test-0123456789' // a made-up value: nothing in these tests leaves the process

const reply = (status, body) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

function client(answer) {
  const seen = []
  const fetchImpl = async (url, init) => {
    seen.push({ url: new URL(url), init })
    return answer(seen.length)
  }
  return { api: createOpenWeather({ key: KEY, baseUrl: 'https://weather.test', fetchImpl }), seen }
}

test('each call goes to its OpenWeather path with the key, in metric units', async () => {
  const { api, seen } = client(() => reply(200, { ok: true }))
  await api.current(43.65, -79.38)
  await api.forecast(43.65, -79.38)
  await api.air(43.65, -79.38)
  await api.direct('Toronto', 5)
  await api.zip('90210,US')
  await api.reverse(43.65, -79.38)
  assert.deepEqual(seen.map((call) => call.url.pathname), ['/data/2.5/weather', '/data/2.5/forecast', '/data/2.5/air_pollution', '/geo/1.0/direct', '/geo/1.0/zip', '/geo/1.0/reverse'])
  assert.ok(seen.every((call) => call.url.searchParams.get('appid') === KEY))
  assert.equal(seen[0].url.searchParams.get('units'), 'metric')
  assert.equal(seen[0].url.searchParams.get('lat'), '43.65')
  assert.equal(seen[3].url.searchParams.get('q'), 'Toronto')
  assert.equal(seen[3].url.searchParams.get('limit'), '5')
  assert.equal(seen[4].url.searchParams.get('zip'), '90210,US')
})

test('without a key nothing is sent and the refusal says what to set', async () => {
  let sent = 0
  const api = createOpenWeather({ key: '', baseUrl: 'https://weather.test', fetchImpl: async () => ((sent += 1), reply(200, {})) })
  await assert.rejects(api.current(1, 2), { status: 503, code: 'weather_not_configured', message: /OPENWEATHER_API_KEY/ })
  assert.equal(sent, 0)
})

test('OpenWeather’s refusals become errors a person can act on', async () => {
  await assert.rejects(client(() => reply(401, { cod: 401, message: 'Invalid API key' })).api.current(1, 2), { status: 502, code: 'weather_key_rejected', message: /two hours/ })
  await assert.rejects(client(() => reply(429, { cod: 429 })).api.current(1, 2), { status: 503, code: 'weather_busy' })
  await assert.rejects(client(() => reply(500, 'oops')).api.current(1, 2), { status: 502, code: 'weather_unavailable', message: /500/ })
  await assert.rejects(client(() => reply(200, '<html>not json</html>')).api.current(1, 2), { status: 502, code: 'weather_unavailable' })
})

test('a place OpenWeather does not know is null, not an error', async () => {
  assert.equal(await client(() => reply(404, { cod: '404', message: 'not found' })).api.zip('00000,US'), null)
})

test('a call that does not come back in time is reported as that', async () => {
  // A request that never answers. (The timer only keeps the test process alive until the timeout fires.)
  const hang = (url, { signal }) =>
    new Promise((resolve, reject) => {
      const keepAlive = setTimeout(resolve, 5000)
      signal.addEventListener('abort', () => {
        clearTimeout(keepAlive)
        reject(signal.reason)
      })
    })
  const api = createOpenWeather({ key: KEY, baseUrl: 'https://weather.test', fetchImpl: hang, timeoutMs: 30 })
  await assert.rejects(api.current(1, 2), { status: 504, code: 'weather_unreachable' })
  const down = createOpenWeather({ key: KEY, baseUrl: 'https://weather.test', fetchImpl: async () => { throw new TypeError('fetch failed') } })
  await assert.rejects(down.current(1, 2), { status: 504, code: 'weather_unreachable' })
})

test('the key never appears in an error', async () => {
  for (const answer of [() => reply(401, {}), () => reply(429, {}), () => reply(503, 'x'), () => { throw new Error(`cannot reach https://weather.test/?appid=${KEY}`) }]) {
    const error = await client(answer).api.current(1, 2).catch((err) => err)
    assert.ok(!JSON.stringify({ message: error.message, code: error.code, stack: error.stack }).includes(KEY))
  }
})

test('the place search says who is asking and leaves a second between requests', async () => {
  const seen = []
  const waits = []
  const search = createNominatim({
    baseUrl: 'https://osm.test',
    contact: 'https://example.test/app',
    fetchImpl: async (url, init) => (seen.push({ url: new URL(url), init }), reply(200, [{ lat: '1', lon: '2', name: 'X' }])),
    wait: async (ms) => waits.push(ms),
  })
  const [first, second] = await Promise.all([search.search('cn tower'), search.search('eiffel tower')])
  assert.equal(first[0].name, 'X')
  assert.equal(second.length, 1)
  assert.equal(seen[0].url.pathname, '/search')
  assert.equal(seen[0].url.searchParams.get('q'), 'cn tower')
  assert.equal(seen[0].url.searchParams.get('format'), 'jsonv2')
  assert.equal(seen[0].url.searchParams.get('addressdetails'), '1')
  assert.match(seen[0].init.headers['user-agent'], /^WeatherDashboard\/2\.0 \(https:\/\/example\.test\/app\)$/)
  assert.equal(waits.length, 1) // the second request waited for its turn
  assert.ok(waits[0] > 1000 && waits[0] <= 1100, `waited ${waits[0]}`)
})

test('a failing place search is an error, and the one after it still runs', async () => {
  let n = 0
  const search = createNominatim({ baseUrl: 'https://osm.test', contact: 'x', gapMs: 0, fetchImpl: async () => ((n += 1) === 1 ? reply(503, 'busy') : reply(200, [])) })
  await assert.rejects(search.search('a'), { status: 502, code: 'search_unavailable' })
  assert.deepEqual(await search.search('b'), [])
})

test('settings are read from the environment and trimmed', () => {
  const config = readConfig({ OPENWEATHER_API_KEY: '  abc  ', MONGODB_URI: ' mongodb+srv://user:secret@cluster.example.net/weather?retryWrites=true ', PORT: '5050', ALLOWED_ORIGINS: 'https://a.test/, https://b.test' })
  assert.equal(config.openWeather.key, 'abc')
  assert.equal(config.openWeather.baseUrl, 'https://api.openweathermap.org')
  assert.equal(config.sample, false)
  assert.equal(config.mongo.dbName, 'weather')
  assert.equal(config.port, 5050)
  assert.deepEqual(config.allowedOrigins, ['https://a.test', 'https://b.test'])
  assert.equal(config.placesStore, 'mongo')
})

test('with nothing set the defaults are safe', () => {
  const config = readConfig({})
  assert.equal(config.openWeather.key, '')
  assert.equal(config.mongo.uri, '')
  assert.equal(config.mongo.dbName, 'weather_dashboard')
  assert.equal(config.port, 4000)
  assert.deepEqual(config.allowedOrigins, [])
})

test('pointing at anything but OpenWeather marks the data as a sample', () => {
  assert.equal(readConfig({ OPENWEATHER_BASE_URL: 'http://127.0.0.1:4010/' }).sample, true)
  assert.equal(readConfig({ OPENWEATHER_BASE_URL: 'http://127.0.0.1:4010/' }).openWeather.baseUrl, 'http://127.0.0.1:4010')
})

test('the database name comes from the connection string when it has one', () => {
  assert.equal(dbNameFromUri('mongodb+srv://u:p@host.example.net/places?x=1'), 'places')
  assert.equal(dbNameFromUri('mongodb://localhost:27017/my%20db'), 'my db')
  assert.equal(dbNameFromUri('mongodb+srv://u:p@host.example.net/?x=1'), '')
  assert.equal(dbNameFromUri('mongodb+srv://u:p@host.example.net'), '')
  assert.equal(dbNameFromUri(''), '')
})
