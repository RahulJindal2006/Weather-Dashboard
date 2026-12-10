import assert from 'node:assert/strict'
import { after, describe, test } from 'node:test'
import { MongoClient } from 'mongodb'
import { createMemoryPlaces } from '../server/stores/memoryPlaces.js'
import { createMongoPlaces } from '../server/stores/mongoPlaces.js'
import { MAX_PLACES, STALE_DAYS } from '../server/stores/shape.js'

// One set of expectations for both stores of saved places, so the in-memory one used by the sample
// mode and the other tests cannot drift from what MongoDB does.
//
// The MongoDB half runs only when MONGODB_URI_TEST points at a server you can spare:
//   MONGODB_URI_TEST=mongodb://127.0.0.1:27017 npm test
// It makes a database of its own and drops it afterwards.

const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const TORONTO = { name: 'Toronto', state: 'Ontario', country: 'CA', lat: 43.6532, lon: -79.3832 }
const MIAMI = { name: 'Miami', state: 'Florida', country: 'US', lat: 25.7617, lon: -80.1918 }
const NO_SUCH_ID = '0123456789abcdef01234567'

function contract(name, make) {
  describe(`saved places, ${name}`, () => {
    let clock = Date.UTC(2026, 10, 20, 12)
    const store = make(() => new Date((clock += 1000))) // each write is a second after the last
    after(() => store.close())

    test('starts empty and answers a ping', async () => {
      await store.ping()
      assert.deepEqual(await store.list(A), [])
    })

    test('a saved place comes back with an id and nothing internal', async () => {
      const place = await store.create(A, TORONTO)
      assert.match(place.id, /^[0-9a-f]{24}$/)
      assert.deepEqual(Object.keys(place).sort(), ['country', 'createdAt', 'id', 'label', 'lat', 'lon', 'name', 'state', 'updatedAt'])
      assert.deepEqual({ name: place.name, state: place.state, country: place.country, lat: place.lat, lon: place.lon, label: place.label }, { ...TORONTO, label: '' })
      assert.equal(place.createdAt, place.updatedAt)
      assert.ok(!Number.isNaN(Date.parse(place.createdAt)))
    })

    test('places are listed oldest first, and only to the browser that saved them', async () => {
      await store.create(A, MIAMI)
      await store.create(B, MIAMI)
      assert.deepEqual((await store.list(A)).map((place) => place.name), ['Toronto', 'Miami'])
      assert.deepEqual((await store.list(B)).map((place) => place.name), ['Miami'])
    })

    test('the same spot cannot be saved twice by one browser, whatever it is called', async () => {
      await assert.rejects(store.create(A, { ...TORONTO, name: 'Downtown', lat: 43.6549 }), { status: 409, code: 'already_saved' })
      assert.equal((await store.list(A)).length, 2)
    })

    test('a label can be set, changed and cleared, and the place remembers when', async () => {
      const [toronto] = await store.list(A)
      const home = await store.rename(A, toronto.id, 'Home')
      assert.equal(home.label, 'Home')
      assert.equal(home.name, 'Toronto')
      assert.ok(Date.parse(home.updatedAt) > Date.parse(home.createdAt))
      assert.equal((await store.rename(A, toronto.id, '')).label, '')
      assert.equal((await store.list(A))[0].label, '')
    })

    test('another browser cannot relabel or remove a place, and neither can a wrong id', async () => {
      const [toronto] = await store.list(A)
      assert.equal(await store.rename(B, toronto.id, 'Stolen'), null)
      assert.equal(await store.remove(B, toronto.id), false)
      assert.equal(await store.rename(A, NO_SUCH_ID, 'x'), null)
      assert.equal(await store.remove(A, NO_SUCH_ID), false)
      assert.equal((await store.list(A))[0].label, '')
    })

    test('removing a place removes that one only', async () => {
      const [toronto] = await store.list(A)
      assert.equal(await store.remove(A, toronto.id), true)
      assert.equal(await store.remove(A, toronto.id), false)
      assert.deepEqual((await store.list(A)).map((place) => place.name), ['Miami'])
      assert.equal((await store.list(B)).length, 1)
    })

    test(`the ${MAX_PLACES + 1}th place is refused`, async () => {
      for (let i = (await store.list(A)).length; i < MAX_PLACES; i += 1) await store.create(A, { name: `Place ${i}`, state: '', country: '', lat: i, lon: -i })
      assert.equal((await store.list(A)).length, MAX_PLACES)
      await assert.rejects(store.create(A, { name: 'One more', state: '', country: '', lat: 80, lon: 80 }), { status: 409, code: 'too_many_places' })
      assert.equal((await store.list(B)).length, 1) // the limit is each browser's own
    })
  })
}

contract('in memory', (now) => createMemoryPlaces({ now }))

const uri = process.env.MONGODB_URI_TEST
if (uri) {
  const dbName = `weather_test_${process.pid}`
  contract('in MongoDB', (now) => createMongoPlaces({ uri, dbName, now }))

  describe('MongoDB itself', () => {
    const client = new MongoClient(uri)
    after(async () => {
      await client.db(dbName).dropDatabase()
      await client.close()
    })

    test('the indexes are in place: one record per browser and spot, and old records expire', async () => {
      const indexes = await client.db(dbName).collection('places').indexes()
      const unique = indexes.find((index) => index.unique)
      assert.deepEqual(unique.key, { deviceId: 1, key: 1 })
      const expiring = indexes.find((index) => index.expireAfterSeconds !== undefined)
      assert.deepEqual(expiring.key, { seenAt: 1 })
      assert.equal(expiring.expireAfterSeconds, STALE_DAYS * 86400)
    })

    test('each record says which browser it belongs to and when it was last seen', async () => {
      const doc = await client.db(dbName).collection('places').findOne({ name: 'Miami' })
      assert.match(doc.deviceId, /^[ab]{8}-/)
      assert.equal(doc.key, '25.76,-80.19')
      assert.ok(doc.seenAt instanceof Date && doc.createdAt instanceof Date)
    })

    test('opening the list marks an old record as seen, so a place in use is never cleared out', async () => {
      const places = client.db(dbName).collection('places')
      const long = new Date(Date.UTC(2026, 0, 1))
      await places.updateMany({ deviceId: B }, { $set: { seenAt: long } })
      const store = createMongoPlaces({ uri, dbName, now: () => new Date(Date.UTC(2026, 10, 21)) })
      await store.list(B)
      await store.close()
      assert.equal((await places.findOne({ deviceId: B })).seenAt.toISOString(), '2026-11-21T00:00:00.000Z')
    })
  })
}

describe('MongoDB that is not there', () => {
  test('with no connection string nothing is attempted and the refusal says what to set', async () => {
    const store = createMongoPlaces({ uri: '', dbName: 'x' })
    await assert.rejects(store.list(A), { status: 503, code: 'database_not_configured', message: /MONGODB_URI/ })
    await assert.rejects(store.ping(), { code: 'database_not_configured' })
    await store.close()
  })

  test('a server that cannot be reached is reported as unavailable, each time it is tried, with the detail in the log', async () => {
    const logged = []
    const store = createMongoPlaces({ uri: 'mongodb://127.0.0.1:9/', dbName: 'x', timeoutMs: 300, log: (line) => logged.push(line) })
    await assert.rejects(store.list(A), { status: 503, code: 'database_unavailable' })
    await assert.rejects(store.create(A, TORONTO), { status: 503, code: 'database_unavailable' }) // a second request tries again instead of hanging on the first failure
    assert.equal(logged.length, 2)
    assert.match(logged[0], /^database: Mongo\w+: /)
    await store.close()
  })
})
