// What the two stores of saved places (MongoDB, and memory for the sample mode and the tests) have in common.

/** How many places one browser may save. */
export const MAX_PLACES = 12

/** A browser that has not opened the page for this long has its saved places removed. */
export const STALE_DAYS = 180

/** Two saves within about a kilometre of each other are the same place. */
export const placeKey = (lat, lon) => `${lat.toFixed(2)},${lon.toFixed(2)}`

/** A stored record as the API sends it: no owner, no internal fields. */
export function present(doc) {
  return {
    id: String(doc._id),
    name: doc.name,
    state: doc.state || '',
    country: doc.country || '',
    lat: doc.lat,
    lon: doc.lon,
    label: doc.label || '',
    createdAt: new Date(doc.createdAt).toISOString(),
    updatedAt: new Date(doc.updatedAt).toISOString(),
  }
}
