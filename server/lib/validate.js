import { badRequest } from './errors.js'

// Reads and checks what a request sends. Anything wrong is refused with a sentence that says what is wanted.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const OBJECT_ID = /^[0-9a-f]{24}$/i

export const LABEL_MAX = 40
export const NAME_MAX = 80
export const QUERY_MAX = 80

/** Text with control characters removed and runs of white space made single, or null if it is not text. */
export function tidy(value, max) {
  if (typeof value !== 'string') return null
  // eslint-disable-next-line no-control-regex
  const clean = value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim()
  return clean.length > max ? null : clean
}

const inRange = (value, limit) => Number.isFinite(value) && Math.abs(value) <= limit
const isBlank = (value) => value === undefined || value === null || String(value).trim() === ''

/** A latitude and a longitude from two values, or a refusal. */
export function readCoords(latValue, lonValue) {
  const lat = Number(latValue)
  const lon = Number(lonValue)
  if (isBlank(latValue) || isBlank(lonValue) || !inRange(lat, 90) || !inRange(lon, 180)) {
    throw badRequest('bad_coordinates', 'Give a latitude between -90 and 90 and a longitude between -180 and 180.')
  }
  return { lat, lon }
}

/** Rounded to about a hundred metres: close enough for weather, and it lets nearby requests share a cached answer. */
export const roundCoords = ({ lat, lon }) => ({ lat: Math.round(lat * 1000) / 1000, lon: Math.round(lon * 1000) / 1000 })

/** What was typed into the search box. */
export function readQuery(value) {
  const q = tidy(value, QUERY_MAX)
  if (q === null || q.length < 2) throw badRequest('bad_query', `Type between 2 and ${QUERY_MAX} characters to search.`)
  return q
}

/** Saved places belong to a browser, which names itself with a random id it made up once. */
export function readDeviceId(header) {
  if (typeof header !== 'string' || !UUID.test(header.trim())) {
    throw badRequest('bad_device', 'This request does not say which browser it is from.')
  }
  return header.trim().toLowerCase()
}

export function readPlaceId(value) {
  if (typeof value !== 'string' || !OBJECT_ID.test(value)) throw badRequest('bad_id', 'That is not the id of a saved place.')
  return value.toLowerCase()
}

/** A place to save: where it is and what it is called. */
export function readPlace(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw badRequest('bad_place', 'Send the place to save as an object.')
  const name = tidy(body.name, NAME_MAX)
  if (!name) throw badRequest('bad_place', `A place needs a name of 1 to ${NAME_MAX} characters.`)
  const state = body.state === undefined || body.state === null ? '' : tidy(body.state, NAME_MAX)
  if (state === null) throw badRequest('bad_place', `The region must be text of at most ${NAME_MAX} characters.`)
  const country = body.country === undefined || body.country === null ? '' : tidy(body.country, 2)
  if (country === null || !/^[A-Za-z]{0,2}$/.test(country)) throw badRequest('bad_place', 'The country must be a two-letter code.')
  const { lat, lon } = readCoords(body.lat, body.lon)
  return { name, state, country: country.toUpperCase(), lat: Math.round(lat * 10000) / 10000, lon: Math.round(lon * 10000) / 10000 }
}

/** A new label for a saved place. An empty label puts the place's own name back. */
export function readLabel(body) {
  const label = tidy(body?.label, LABEL_MAX)
  if (label === null) throw badRequest('bad_label', `A label is text of at most ${LABEL_MAX} characters.`)
  return label
}
