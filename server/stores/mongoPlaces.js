import { conflict, unavailable } from '../lib/errors.js'
import { MAX_PLACES, STALE_DAYS, placeKey, present } from './shape.js'

const DAY_MS = 86400000

// The driver is large, and most visits never touch saved places. It is loaded by the first request that
// needs the database, so every other request (the weather, above all) starts without waiting for it.
let driver = null
const loadDriver = () => (driver ??= import('mongodb'))

// Saved places in MongoDB, one record per place, each belonging to the browser that saved it.
//
// The connection is made on the first request that needs it and then reused: on a serverless host the
// module stays loaded between requests, so later requests find it open. If connecting fails, the next
// request tries again instead of the server being stuck with a dead connection.
export function createMongoPlaces({ uri, dbName, timeoutMs = 5000, now = () => new Date(), log = console.error }) {
  let opening = null // promise of { client, places }

  function open() {
    if (!uri) return Promise.reject(unavailable('database_not_configured', 'Saved places need a database. Set MONGODB_URI.'))
    if (!opening) {
      opening = (async () => {
        const { MongoClient } = await loadDriver()
        const client = new MongoClient(uri, { serverSelectionTimeoutMS: timeoutMs, maxPoolSize: 5, appName: 'weather-dashboard' })
        try {
          await client.connect()
          const places = client.db(dbName).collection('places')
          await places.createIndex({ deviceId: 1, key: 1 }, { unique: true }) // one record per browser and place
          await places.createIndex({ deviceId: 1, createdAt: 1 })
          await places.createIndex({ seenAt: 1 }, { expireAfterSeconds: STALE_DAYS * 86400 }) // MongoDB removes what nobody has opened
          return { client, places }
        } catch (err) {
          await client.close().catch(() => {})
          throw err
        }
      })()
      opening.catch(() => {
        opening = null
      })
    }
    return opening
  }

  // Runs one piece of database work. Our own refusals pass through; anything else is the database
  // being unreachable, which the page is told in those words while the detail goes to the log.
  async function work(task) {
    try {
      const { places } = await open()
      return await task(places)
    } catch (err) {
      if (err?.name === 'HttpError') throw err
      log(`database: ${err?.name || 'Error'}: ${err?.message || err}`)
      throw unavailable('database_unavailable', 'The database could not be reached. Saved places are unavailable for now.')
    }
  }

  return {
    kind: 'mongo',

    async ping() {
      const { client } = await open()
      await client.db(dbName).command({ ping: 1 })
    },

    list(deviceId) {
      return work(async (places) => {
        const docs = await places.find({ deviceId }).sort({ createdAt: 1 }).limit(MAX_PLACES).toArray()
        // Note that this browser is still here, at most once a day, so its places are not cleared out.
        const at = now()
        if (docs.some((doc) => !doc.seenAt || at - doc.seenAt > DAY_MS)) await places.updateMany({ deviceId }, { $set: { seenAt: at } })
        return docs.map(present)
      })
    },

    create(deviceId, place) {
      return work(async (places) => {
        if ((await places.countDocuments({ deviceId })) >= MAX_PLACES) {
          throw conflict('too_many_places', `You can save up to ${MAX_PLACES} places. Delete one to save another.`)
        }
        const at = now()
        const doc = { deviceId, key: placeKey(place.lat, place.lon), ...place, label: '', createdAt: at, updatedAt: at, seenAt: at }
        try {
          const { insertedId } = await places.insertOne(doc)
          return present({ ...doc, _id: insertedId })
        } catch (err) {
          if (err?.code === 11000) throw conflict('already_saved', 'That place is already saved.') // the unique index refused it
          throw err
        }
      })
    },

    rename(deviceId, id, label) {
      return work(async (places) => {
        const { ObjectId } = await loadDriver()
        const doc = await places.findOneAndUpdate({ _id: new ObjectId(id), deviceId }, { $set: { label, updatedAt: now() } }, { returnDocument: 'after' })
        return doc ? present(doc) : null
      })
    },

    remove(deviceId, id) {
      return work(async (places) => {
        const { ObjectId } = await loadDriver()
        const { deletedCount } = await places.deleteOne({ _id: new ObjectId(id), deviceId })
        return deletedCount === 1
      })
    },

    async close() {
      if (!opening) return
      const { client } = await opening.catch(() => ({}))
      opening = null
      await client?.close()
    },
  }
}
