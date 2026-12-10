import { HttpError } from './errors.js'

// OpenStreetMap's Nominatim finds what OpenWeather's geocoder cannot: landmarks, addresses and postal
// codes anywhere. It is a free service run on donated servers, with a usage policy this file follows:
// https://operations.osmfoundation.org/policies/nominatim/
//   - at most one request a second        (requests are queued and spaced out below)
//   - say who is asking                   (the User-Agent names this application)
//   - no search-as-you-type               (routes/geo.js only comes here when a search is submitted)
//   - keep results                        (routes/geo.js caches them)
//   - credit OpenStreetMap                (the page's footer does)
export function createNominatim({ baseUrl, contact, fetchImpl = fetch, timeoutMs = 6000, gapMs = 1100, wait = sleep }) {
  let queue = Promise.resolve()
  let lastCall = 0

  // One request at a time, each at least `gapMs` after the one before.
  function inTurn(task) {
    const run = queue.then(async () => {
      const since = Date.now() - lastCall
      if (since < gapMs) await wait(gapMs - since)
      try {
        return await task()
      } finally {
        lastCall = Date.now()
      }
    })
    queue = run.catch(() => {})
    return run
  }

  return {
    /** Up to `limit` places matching free text. */
    search(q, limit = 5) {
      return inTurn(async () => {
        const url = new URL(baseUrl + '/search')
        url.searchParams.set('q', q)
        url.searchParams.set('format', 'jsonv2')
        url.searchParams.set('addressdetails', '1')
        url.searchParams.set('limit', String(limit))
        let response
        try {
          response = await fetchImpl(url, {
            headers: { accept: 'application/json', 'accept-language': 'en', 'user-agent': `WeatherDashboard/2.0 (${contact})` },
            signal: AbortSignal.timeout(timeoutMs),
          })
        } catch {
          throw new HttpError(504, 'search_unreachable', 'The place search did not answer in time. Try again in a moment.')
        }
        if (!response.ok) throw new HttpError(502, 'search_unavailable', `The place search answered with an error (${response.status}).`)
        const found = await response.json().catch(() => [])
        return Array.isArray(found) ? found : []
      })
    },
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}
