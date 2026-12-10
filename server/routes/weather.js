import { Router } from 'express'
import { badRequest, notFound } from '../lib/errors.js'
import { normalizeGlance, normalizeWeather } from '../lib/normalize.js'
import { readCoords, roundCoords } from '../lib/validate.js'

const MINUTE = 60000
const MAX_POINTS = 12

// Weather for a point on the map.
//
//   GET /api/weather?lat=43.65&lon=-79.38       everything the dashboard shows for one place
//   GET /api/weather/glance?at=43.65,-79.38;25.77,-80.19    the temperature and sky now, for up to 12 places
//
// Answers are kept for a few minutes, here and (through the Cache-Control header) at the host's edge,
// so a busy page costs OpenWeather very few calls.
export function weatherRoutes({ openWeather, cache, sample }) {
  const router = Router()

  // Current conditions are shared by both routes, so a saved place that is also on screen costs one call.
  const currentAt = ({ lat, lon }) => cache.get(`now:${lat},${lon}`, 10 * MINUTE, () => openWeather.current(lat, lon))

  router.get('/weather', async (req, res) => {
    const point = roundCoords(readCoords(req.query.lat, req.query.lon))
    const data = await cache.get(`all:${point.lat},${point.lon}`, 5 * MINUTE, async () => {
      const [current, forecast, air] = await Promise.all([
        currentAt(point),
        openWeather.forecast(point.lat, point.lon),
        // The dashboard is still worth showing without air quality, so its failure is not everyone's.
        openWeather.air(point.lat, point.lon).catch(() => null),
      ])
      if (!current || !forecast) throw notFound('no_weather', 'There is no weather data for that location.')
      return normalizeWeather({ current, forecast, air })
    })
    res.set('Cache-Control', 'public, max-age=60, s-maxage=300, stale-while-revalidate=600')
    res.json({ ...data, sample })
  })

  router.get('/weather/glance', async (req, res) => {
    const parts = String(req.query.at ?? '').split(';').filter(Boolean)
    if (parts.length === 0 || parts.length > MAX_POINTS) {
      throw badRequest('bad_points', `Give between 1 and ${MAX_POINTS} points as "lat,lon" separated by semicolons.`)
    }
    const points = parts.map((part) => {
      const [lat, lon, extra] = part.split(',')
      if (extra !== undefined) throw badRequest('bad_points', 'Each point is "lat,lon".')
      return roundCoords(readCoords(lat, lon))
    })
    // One place failing (or having no data) leaves a gap; the others still answer.
    const results = await Promise.allSettled(points.map(currentAt))
    const glances = results.map((result, i) => {
      if (result.status !== 'fulfilled' || !result.value) return { ...points[i], ok: false }
      try {
        return { ...points[i], ok: true, ...normalizeGlance(result.value) }
      } catch {
        return { ...points[i], ok: false }
      }
    })
    // If every place failed for the same reason (no key, key refused), say so instead of sending only gaps.
    const failures = results.filter((result) => result.status === 'rejected')
    if (failures.length === results.length) throw failures[0].reason
    res.set('Cache-Control', 'public, max-age=60, s-maxage=300, stale-while-revalidate=600')
    res.json({ glances, sample })
  })

  return router
}
