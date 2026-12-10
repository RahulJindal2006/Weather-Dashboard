import { Router } from 'express'
import { placeFromNominatim, placeFromOpenWeather, uniquePlaces } from '../lib/normalize.js'
import { rateLimit } from '../lib/rateLimit.js'
import { readCoords, readQuery, roundCoords } from '../lib/validate.js'

const HOUR = 3600000

// Finding places.
//
//   GET /api/geo/search?q=tor             suggestions while typing: towns and cities, from OpenWeather
//   GET /api/geo/search?q=cn+tower&full=1 a submitted search: also landmarks, addresses and postal codes
//   GET /api/geo/reverse?lat=..&lon=..    the name of the nearest place, for "use my location"
//   GET /api/geo/near                     roughly where the visitor is, from the host's network headers
export function geoRoutes({ openWeather, nominatim, cache, sample }) {
  const router = Router()
  const searching = rateLimit({ windowMs: 60000, max: 60 })

  router.get('/geo/search', searching, async (req, res) => {
    const q = readQuery(req.query.q)
    const full = req.query.full === '1'
    const key = q.toLowerCase()

    let places = await cache.get(`geo:${key}`, 24 * HOUR, async () => {
      const found = await openWeather.direct(q, 5)
      return uniquePlaces((found || []).map(placeFromOpenWeather))
    })
    let source = 'openweather'

    // OpenWeather only knows towns and cities. For a submitted search that it cannot place, ask
    // OpenStreetMap, which also knows landmarks, addresses and postal codes. Never while typing:
    // its usage policy does not allow search-as-you-type.
    if (places.length === 0 && full) {
      places = await cache.get(`osm:${key}`, 7 * 24 * HOUR, async () => {
        const found = await nominatim.search(q, 5)
        return uniquePlaces(found.map(placeFromNominatim))
      })
      source = 'openstreetmap'
    }

    res.set('Cache-Control', 'public, max-age=300, s-maxage=86400')
    res.json({ places, source, sample })
  })

  router.get('/geo/reverse', searching, async (req, res) => {
    const exact = readCoords(req.query.lat, req.query.lon)
    const point = roundCoords(exact)
    const place = await cache.get(`rev:${point.lat},${point.lon}`, 24 * HOUR, async () => {
      const found = await openWeather.reverse(point.lat, point.lon)
      return placeFromOpenWeather(found?.[0]) ?? null
    })
    res.set('Cache-Control', 'public, max-age=300, s-maxage=86400')
    // The name is the nearest town's; the point stays where it was asked for.
    res.json({ place: place ? { ...place, lat: point.lat, lon: point.lon } : null, sample })
  })

  // Vercel adds the visitor's approximate city and coordinates to each request, worked out from their
  // network address (https://vercel.com/docs/headers/request-headers). Nothing is stored. Off Vercel the
  // headers are absent and the page falls back to its default place.
  router.get('/geo/near', (req, res) => {
    res.set('Cache-Control', 'private, no-store')
    const lat = Number(req.get('x-vercel-ip-latitude'))
    const lon = Number(req.get('x-vercel-ip-longitude'))
    let name
    try {
      name = decodeURIComponent(req.get('x-vercel-ip-city') || '')
    } catch {
      name = ''
    }
    if (!name || !req.get('x-vercel-ip-latitude') || !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
      return res.json({ place: null })
    }
    const country = String(req.get('x-vercel-ip-country') || '').slice(0, 2).toUpperCase()
    res.json({ place: { name: name.slice(0, 80), state: '', country, ...roundCoords({ lat, lon }) } })
  })

  return router
}
