import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import express from 'express'
import { readConfig } from './config.js'
import { createCache } from './lib/cache.js'
import { HttpError, errorBody } from './lib/errors.js'
import { createNominatim } from './lib/nominatim.js'
import { createOpenWeather } from './lib/openweather.js'
import { rateLimit } from './lib/rateLimit.js'
import { geoRoutes } from './routes/geo.js'
import { placesRoutes } from './routes/places.js'
import { weatherRoutes } from './routes/weather.js'
import { createMemoryPlaces } from './stores/memoryPlaces.js'
import { createMongoPlaces } from './stores/mongoPlaces.js'

/**
 * The whole API as an Express app. `parts` lets the tests swap in a stand-in for anything that would
 * otherwise reach outside the process: the weather service, the place search, the database.
 */
export function createApp(parts = {}) {
  const config = parts.config ?? readConfig()
  const cache = parts.cache ?? createCache()
  const openWeather = parts.openWeather ?? createOpenWeather(config.openWeather)
  const nominatim = parts.nominatim ?? createNominatim({ baseUrl: config.nominatimUrl, contact: config.contact })
  const store = parts.store ?? (config.placesStore === 'memory' ? createMemoryPlaces() : createMongoPlaces(config.mongo))
  const log = parts.log ?? console.error

  const app = express()
  app.disable('x-powered-by')

  app.use((req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff')
    next()
  })

  // The page and the API normally share one address, and then none of this applies. It is for the
  // case where the page is hosted somewhere else and ALLOWED_ORIGINS names where.
  if (config.allowedOrigins.length > 0) {
    app.use('/api', (req, res, next) => {
      const origin = req.get('origin')
      if (origin && config.allowedOrigins.includes(origin)) {
        res.set('Access-Control-Allow-Origin', origin)
        res.set('Access-Control-Allow-Headers', 'Content-Type, X-Device-Id')
        res.set('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE')
        res.vary('Origin')
      }
      if (req.method === 'OPTIONS') return res.status(204).end()
      next()
    })
  }

  app.use('/api', rateLimit({ windowMs: 60000, max: 240 }))
  app.use(express.json({ limit: '10kb' }))

  // What is set up and what is not, without giving any secret away. The page reads this once to decide
  // whether to offer saved places and whether to say the numbers are a sample.
  app.get('/api/health', async (req, res) => {
    let database = 'ok'
    try {
      await store.ping()
    } catch (err) {
      database = err?.code === 'database_not_configured' ? 'not_configured' : 'unavailable'
    }
    res.set('Cache-Control', 'no-store')
    res.json({ ok: true, weather: config.openWeather.key ? 'configured' : 'not_configured', database, sample: config.sample })
  })

  app.use('/api', weatherRoutes({ openWeather, cache, sample: config.sample }))
  app.use('/api', geoRoutes({ openWeather, nominatim, cache, sample: config.sample }))
  app.use('/api', placesRoutes({ store }))

  app.use('/api', (req, res, next) => next(new HttpError(404, 'not_found', 'There is nothing at that address.')))

  // When the page has been built (`npm run build`) and this server is the host, serve it too.
  // On Vercel the page is served from the edge and only /api reaches this code.
  const dist = fileURLToPath(new URL('../dist/', import.meta.url))
  if (!process.env.VERCEL && existsSync(dist + 'index.html')) {
    app.use(express.static(dist, { maxAge: '1h', index: 'index.html' }))
  }

  // Every failure leaves as JSON in one shape. Express would otherwise answer with an HTML page, and on
  // a serverless host an unhandled error can leave the function in a state it does not recover from.
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    const { status, body } = errorBody(err)
    if (status >= 500 && !(err instanceof HttpError)) log(`${req.method} ${req.path}: ${err?.stack || err}`)
    if (res.headersSent) return res.end()
    res.status(status).json(body)
  })

  app.locals.store = store
  return app
}
