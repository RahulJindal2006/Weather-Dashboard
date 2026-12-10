import { useCallback, useEffect, useRef, useState } from 'react'
import { getWeather, reversePlace } from '../api.js'

const hundredth = (value) => Math.round(value * 100) / 100

/**
 * The weather at a spot picked on the globe.
 *   spot   null until something is picked, then `{ lat, lon, land, status, place, data, error }`:
 *          `status` is "reading", "ready" or "failed"; `place` is the nearest named place, if there is
 *          one; `data` is the weather, in the shape the rest of the page uses
 *   read   picks a spot: `read({ lat, lon }, land)`. An answer still on its way for an earlier spot is dropped.
 *   again  asks once more for the same spot, after a failure
 */
export function useSpot() {
  const [spot, setSpot] = useState(null)
  const asking = useRef(null)
  const last = useRef(null)

  const read = useCallback((point, land = true) => {
    asking.current?.abort()
    const controller = new AbortController()
    asking.current = controller
    const at = { lat: hundredth(point.lat), lon: hundredth(point.lon), land }
    last.current = at
    setSpot({ ...at, status: 'reading', place: null, data: null, error: null })
    // The name is a nicety: if the nearest place cannot be found, the weather is shown without one.
    const name = reversePlace(at.lat, at.lon).then(
      (found) => found?.place ?? null,
      () => null,
    )
    Promise.all([getWeather(at, controller.signal), name])
      .then(([data, place]) => {
        if (!controller.signal.aborted) setSpot({ ...at, status: 'ready', place, data, error: null })
      })
      .catch((error) => {
        if (!controller.signal.aborted && error?.name !== 'AbortError') setSpot({ ...at, status: 'failed', place: null, data: null, error })
      })
  }, [])

  const again = useCallback(() => {
    if (last.current) read(last.current, last.current.land)
  }, [read])

  useEffect(() => () => asking.current?.abort(), [])

  return { spot, read, again }
}
