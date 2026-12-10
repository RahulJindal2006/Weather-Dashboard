import { countryName } from './format.js'

// A place is `{ name, state, country, lat, lon }`. These are the small things done with one:
// naming it, putting it in the address bar, and remembering it between visits.

/** Where the page opens when it knows nothing else about the visitor. */
export const DEFAULT_PLACE = { name: 'Toronto', state: 'Ontario', country: 'CA', lat: 43.6532, lon: -79.3832 }

const isCoordinate = (value, limit) => typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= limit

/** A place made safe to use, or null if it is not one. */
export function cleanPlace(raw) {
  if (!raw || typeof raw !== 'object') return null
  const lat = Number(raw.lat)
  const lon = Number(raw.lon)
  const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 80) : ''
  if (!name || !isCoordinate(lat, 90) || !isCoordinate(lon, 180)) return null
  return {
    name,
    state: typeof raw.state === 'string' ? raw.state.trim().slice(0, 80) : '',
    country: typeof raw.country === 'string' ? raw.country.trim().slice(0, 2).toUpperCase() : '',
    lat: Math.round(lat * 10000) / 10000,
    lon: Math.round(lon * 10000) / 10000,
  }
}

/** "Ontario, Canada": what goes under a place's name. */
export function regionOf(place) {
  return [place.state, countryName(place.country)].filter(Boolean).join(', ')
}

/** "Toronto, Ontario, Canada" */
export function fullName(place) {
  return [place.name, regionOf(place)].filter(Boolean).join(', ')
}

/** "Toronto time", for saying whose clock a time is on; "local time" for a point with no name of its own. */
export const timeName = (place) => (place?.name && !place.name.includes('°') ? `${place.name} time` : 'local time')

/** Two places within about a kilometre of each other are the same place. */
export const samePlace = (a, b) => Boolean(a && b) && a.lat.toFixed(2) === b.lat.toFixed(2) && a.lon.toFixed(2) === b.lon.toFixed(2)

/** Coordinates as a name, for a point nothing else is known about: "43.47° N, 80.52° W". */
export function coordinateName(lat, lon) {
  const part = (value, positive, negative) => `${Math.abs(value).toFixed(2)}° ${value >= 0 ? positive : negative}`
  return `${part(lat, 'N', 'S')}, ${part(lon, 'E', 'W')}`
}

// ── The address bar ────────────────────────────────────────────────────────
/** The place named in a query string, or null. */
export function placeFromSearch(search) {
  const q = new URLSearchParams(search)
  if (!q.has('lat') || !q.has('lon')) return null
  return cleanPlace({ name: q.get('name') || coordinateName(Number(q.get('lat')), Number(q.get('lon'))), state: q.get('state') || '', country: q.get('country') || '', lat: q.get('lat'), lon: q.get('lon') })
}

/** The query string that names a place, so the page can be reloaded or shared. */
export function searchFromPlace(place) {
  const q = new URLSearchParams({ lat: String(place.lat), lon: String(place.lon), name: place.name })
  if (place.state) q.set('state', place.state)
  if (place.country) q.set('country', place.country)
  return `?${q}`
}
