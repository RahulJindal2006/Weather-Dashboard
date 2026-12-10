// Everything the server reads from the environment, in one place. Nothing here is ever sent to the page.

const OPENWEATHER = 'https://api.openweathermap.org'
const NOMINATIM = 'https://nominatim.openstreetmap.org'

const clean = (value) => (typeof value === 'string' ? value.trim() : '')
const noSlash = (url) => url.replace(/\/+$/, '')

/** The database named in a connection string ("mongodb+srv://host/name?x=y" gives "name"), or "". */
export function dbNameFromUri(uri) {
  const found = /^mongodb(?:\+srv)?:\/\/[^/]+\/([^?]*)/.exec(uri || '')
  return found ? decodeURIComponent(found[1]) : ''
}

export function readConfig(env = process.env) {
  const mongoUri = clean(env.MONGODB_URI)
  const base = clean(env.OPENWEATHER_BASE_URL)
  return {
    port: Number(env.PORT) || 4000,
    openWeather: {
      key: clean(env.OPENWEATHER_API_KEY),
      baseUrl: noSlash(base || OPENWEATHER),
    },
    // Anything other than the real service is a stand-in, and the page says so wherever it shows data.
    sample: Boolean(base),
    nominatimUrl: noSlash(clean(env.NOMINATIM_BASE_URL) || NOMINATIM),
    // Nominatim asks every application to say who it is.
    contact: clean(env.CONTACT_URL) || 'https://github.com/RahulJindal2006/PCAccelerator_WeatherAPP',
    mongo: {
      uri: mongoUri,
      dbName: clean(env.MONGODB_DB) || dbNameFromUri(mongoUri) || 'weather_dashboard',
    },
    // "memory" keeps saved places in the server's memory. It is for the sample mode and the tests.
    placesStore: clean(env.PLACES_STORE) === 'memory' ? 'memory' : 'mongo',
    // Only needed when the page is served from somewhere other than this server.
    allowedOrigins: clean(env.ALLOWED_ORIGINS)
      .split(',')
      .map((origin) => noSlash(origin.trim()))
      .filter(Boolean),
  }
}
