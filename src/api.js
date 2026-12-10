import { deviceId } from './lib/storage.js'

// Every request the page makes goes to its own server under /api. The page never talks to
// OpenWeather or holds a key: the server does that.

export class ApiError extends Error {
  constructor(status, code, message) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
  }
}

async function request(path, { method = 'GET', body, signal, device = false } = {}) {
  const headers = {}
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (device) headers['X-Device-Id'] = deviceId()

  let response
  try {
    response = await fetch(`/api${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal })
  } catch (err) {
    if (err?.name === 'AbortError') throw err
    throw new ApiError(0, 'offline', 'The weather could not be fetched. Check your connection and try again.')
  }
  if (response.status === 204) return null

  let data
  try {
    data = await response.json()
  } catch {
    // An answer that is not JSON means the request never reached the API: the page is being
    // served on its own, without its server behind it.
    throw new ApiError(response.status, 'no_server', 'This page’s server did not answer. If you are running it yourself, start it with “npm run dev”.')
  }
  if (!response.ok) {
    throw new ApiError(response.status, data?.error?.code || 'server_error', data?.error?.message || 'Something went wrong. Try again in a moment.')
  }
  return data
}

const point = ({ lat, lon }) => `lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}`

// index.html asks for the first weather while this script is still being fetched, and leaves the
// requests in `window.__early`. Each is used once; if one failed, the question is asked again here, so
// that a failure is described the usual way.
function early(kind) {
  try {
    const found = window.__early?.[kind]
    if (found) window.__early[kind] = null
    return found || null
  } catch {
    return null
  }
}

/** An early request cannot be stopped, but its answer can be refused: once `signal` says stop, it is. */
function heed(promise, signal) {
  if (!signal) return promise
  return new Promise((resolve, reject) => {
    const stop = () => reject(new DOMException('The request was given up.', 'AbortError'))
    if (signal.aborted) return stop()
    signal.addEventListener('abort', stop, { once: true })
    promise.then(resolve, reject)
  })
}

export const getHealth = (signal) => request('/health', { signal })
export function getWeather(place, signal) {
  const ask = () => request(`/weather?${point(place)}`, { signal })
  const started = early('weather')
  if (!started || started.lat !== place.lat || started.lon !== place.lon) return ask()
  return heed(started.promise, signal).catch((error) => (error?.name === 'AbortError' ? Promise.reject(error) : ask()))
}
export const getGlances = (places, signal) => request(`/weather/glance?at=${places.map((place) => `${place.lat},${place.lon}`).join(';')}`, { signal })
export const searchPlaces = (q, { full = false, signal } = {}) => request(`/geo/search?q=${encodeURIComponent(q)}${full ? '&full=1' : ''}`, { signal })
export const reversePlace = (lat, lon) => request(`/geo/reverse?${point({ lat, lon })}`)
export function getNearby(signal) {
  const ask = () => request('/geo/near', { signal })
  const started = early('near')
  if (!started) return ask()
  return heed(started, signal).catch((error) => (error?.name === 'AbortError' ? Promise.reject(error) : ask()))
}

export const listPlaces = (signal) => request('/places', { device: true, signal })
export const createPlace = (place) => request('/places', { method: 'POST', body: place, device: true })
export const renamePlace = (id, label) => request(`/places/${id}`, { method: 'PATCH', body: { label }, device: true })
export const deletePlace = (id) => request(`/places/${id}`, { method: 'DELETE', device: true })
