import { HttpError } from './errors.js'

// The only place that talks to OpenWeather, and the only place the API key is used.
// The key is added to the request here and never appears in an error, a log line or a response.
//
// Docs: https://openweathermap.org/current, /forecast5, /api/air-pollution, /api/geocoding-api
export function createOpenWeather({ key, baseUrl, fetchImpl = fetch, timeoutMs = 6000 }) {
  async function call(path, params) {
    if (!key) {
      throw new HttpError(503, 'weather_not_configured', 'The server has no OpenWeather key. Set OPENWEATHER_API_KEY.')
    }
    const url = new URL(baseUrl + path)
    for (const [name, value] of Object.entries(params)) url.searchParams.set(name, String(value))
    url.searchParams.set('appid', key)

    let response
    try {
      response = await fetchImpl(url, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(timeoutMs) })
    } catch {
      throw new HttpError(504, 'weather_unreachable', 'OpenWeather did not answer in time. Try again in a moment.')
    }
    if (response.status === 404) return null // nothing known for that place or code
    if (response.status === 401) {
      throw new HttpError(
        502,
        'weather_key_rejected',
        'OpenWeather did not accept the server’s API key. A new key can take up to two hours to start working.',
      )
    }
    if (response.status === 429) {
      throw new HttpError(503, 'weather_busy', 'OpenWeather’s limit for this key has been reached. Try again in a minute.')
    }
    if (!response.ok) {
      throw new HttpError(502, 'weather_unavailable', `OpenWeather answered with an error (${response.status}).`)
    }
    try {
      return await response.json()
    } catch {
      throw new HttpError(502, 'weather_unavailable', 'OpenWeather sent a reply that could not be read.')
    }
  }

  return {
    /** Current conditions. Temperatures in °C, wind in m/s. */
    current: (lat, lon) => call('/data/2.5/weather', { lat, lon, units: 'metric' }),
    /** Five days in three-hour steps. */
    forecast: (lat, lon) => call('/data/2.5/forecast', { lat, lon, units: 'metric' }),
    /** Air quality index (1 to 5) and pollutant concentrations in µg/m³. */
    air: (lat, lon) => call('/data/2.5/air_pollution', { lat, lon }),
    /** Up to five places matching a name ("Paris", "Paris,FR", "Springfield,IL,US"). */
    direct: (q, limit = 5) => call('/geo/1.0/direct', { q, limit }),
    /** The place a postal code belongs to ("90210,US"). Null when it is not known. */
    zip: (zip) => call('/geo/1.0/zip', { zip }),
    /** The nearest named place to a point. */
    reverse: (lat, lon) => call('/geo/1.0/reverse', { lat, lon, limit: 1 }),
  }
}
