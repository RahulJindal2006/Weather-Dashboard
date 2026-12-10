import { randomBytes } from 'node:crypto'
import { conflict } from '../lib/errors.js'
import { MAX_PLACES, placeKey, present } from './shape.js'

// Saved places kept in the server's memory. Everything is lost when the server stops.
// Used by the sample mode (`npm run sample`) and by the tests; it behaves as the MongoDB store does.
export function createMemoryPlaces({ now = () => new Date() } = {}) {
  const docs = new Map() // id -> record

  const owned = (deviceId) => [...docs.values()].filter((doc) => doc.deviceId === deviceId).sort((a, b) => a.createdAt - b.createdAt)

  return {
    kind: 'memory',
    async ping() {},
    async list(deviceId) {
      return owned(deviceId).map(present)
    },
    async create(deviceId, place) {
      const mine = owned(deviceId)
      const key = placeKey(place.lat, place.lon)
      if (mine.some((doc) => doc.key === key)) throw conflict('already_saved', 'That place is already saved.')
      if (mine.length >= MAX_PLACES) throw conflict('too_many_places', `You can save up to ${MAX_PLACES} places. Delete one to save another.`)
      const at = now()
      const doc = { _id: randomBytes(12).toString('hex'), deviceId, key, ...place, label: '', createdAt: at, updatedAt: at }
      docs.set(doc._id, doc)
      return present(doc)
    },
    async rename(deviceId, id, label) {
      const doc = docs.get(id)
      if (!doc || doc.deviceId !== deviceId) return null
      doc.label = label
      doc.updatedAt = now()
      return present(doc)
    },
    async remove(deviceId, id) {
      const doc = docs.get(id)
      if (!doc || doc.deviceId !== deviceId) return false
      return docs.delete(id)
    },
    async close() {
      docs.clear()
    },
  }
}
