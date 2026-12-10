import { Router } from 'express'
import { notFound } from '../lib/errors.js'
import { rateLimit } from '../lib/rateLimit.js'
import { readDeviceId, readLabel, readPlace, readPlaceId } from '../lib/validate.js'

// Saved places: create, read, update, delete.
//
//   GET    /api/places          the places this browser has saved, oldest first
//   POST   /api/places          save a place            { name, state, country, lat, lon }
//   PATCH  /api/places/:id      give it a label         { label }   (an empty label restores its name)
//   DELETE /api/places/:id      remove it
//
// There are no accounts. Each browser makes up a random id once and sends it in the X-Device-Id
// header; a browser only ever sees and changes its own places.
export function placesRoutes({ store }) {
  const router = Router()
  const writing = rateLimit({ windowMs: 60000, max: 30 })

  // Saved places are personal: they must never be kept by a shared cache.
  router.use('/places', (req, res, next) => {
    res.set('Cache-Control', 'private, no-store')
    next()
  })

  router.get('/places', async (req, res) => {
    const deviceId = readDeviceId(req.get('x-device-id'))
    res.json({ places: await store.list(deviceId) })
  })

  router.post('/places', writing, async (req, res) => {
    const deviceId = readDeviceId(req.get('x-device-id'))
    const place = await store.create(deviceId, readPlace(req.body))
    res.status(201).json({ place })
  })

  router.patch('/places/:id', writing, async (req, res) => {
    const deviceId = readDeviceId(req.get('x-device-id'))
    const place = await store.rename(deviceId, readPlaceId(req.params.id), readLabel(req.body))
    if (!place) throw notFound('no_such_place', 'That saved place does not exist any more.')
    res.json({ place })
  })

  router.delete('/places/:id', writing, async (req, res) => {
    const deviceId = readDeviceId(req.get('x-device-id'))
    const removed = await store.remove(deviceId, readPlaceId(req.params.id))
    if (!removed) throw notFound('no_such_place', 'That saved place does not exist any more.')
    res.status(204).end()
  })

  return router
}
