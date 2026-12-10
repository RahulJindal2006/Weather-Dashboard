// A small web server that answers as OpenWeather (and, for place searches, OpenStreetMap's Nominatim)
// would, with made-up weather from generate.js. It checks nothing about the key it is sent.
import { createServer } from 'node:http'
import { airPollution, currentWeather, forecast, geocode, landmarkSearch, reverseGeocode } from './generate.js'

/** Starts the stand-in. `clock` returns the moment to report, in Unix seconds (the real time by default). */
export function startStandIn({ port = 4010, clock = () => Math.floor(Date.now() / 1000) } = {}) {
  const server = createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost')
    const q = url.searchParams
    const send = (status, body) => {
      res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify(body))
    }
    const lat = Number(q.get('lat'))
    const lon = Number(q.get('lon'))
    const needsPoint = ['/data/2.5/weather', '/data/2.5/forecast', '/data/2.5/air_pollution', '/geo/1.0/reverse'].includes(url.pathname)
    if (needsPoint && (!q.get('lat') || !q.get('lon') || !Number.isFinite(lat) || !Number.isFinite(lon))) {
      return send(400, { cod: '400', message: 'Nothing to geocode' })
    }
    switch (url.pathname) {
      case '/data/2.5/weather':
        return send(200, currentWeather(lat, lon, clock()))
      case '/data/2.5/forecast':
        return send(200, forecast(lat, lon, clock()))
      case '/data/2.5/air_pollution':
        return send(200, airPollution(lat, lon, clock()))
      case '/geo/1.0/direct':
        return send(200, geocode(q.get('q') || '', Number(q.get('limit')) || 5))
      case '/geo/1.0/reverse':
        return send(200, reverseGeocode(lat, lon))
      case '/geo/1.0/zip':
        return send(404, { cod: '404', message: 'not found' })
      case '/search': // Nominatim
        return send(200, landmarkSearch(q.get('q') || '', Number(q.get('limit')) || 5))
      default:
        return send(404, { cod: '404', message: 'Internal error' })
    }
  })
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve(server)))
}
