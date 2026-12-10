import { useCallback, useEffect, useState } from 'react'
import { getNearby } from '../api.js'
import { DEFAULT_PLACE, cleanPlace, placeFromSearch, samePlace, searchFromPlace } from '../lib/place.js'
import { read, write } from '../lib/storage.js'

const LAST = 'weather.last'

// The address bar is a convenience. Where it cannot be written (some embedded pages refuse), the
// page carries on without it.
function setAddress(how, search) {
  try {
    window.history[how](null, '', search)
  } catch {
    // nothing to do
  }
}

/**
 * Which place the page is showing.
 *
 * On arrival it is, in order: the place in the address bar; the place shown last time; roughly where
 * the visitor is, if the host says (see /api/geo/near); and otherwise the default. After that it is
 * whatever was chosen, and each choice is a step in the browser's history, so Back returns to the
 * place before.
 */
export function usePlace() {
  const [place, setPlace] = useState(() => placeFromSearch(window.location.search) ?? cleanPlace(read(LAST, null)))

  // Nothing in the address bar and nothing remembered: ask the server roughly where this is.
  useEffect(() => {
    if (place) return undefined
    const controller = new AbortController()
    const giveUp = setTimeout(() => controller.abort(), 2500)
    getNearby(controller.signal)
      .then((result) => cleanPlace(result?.place))
      .catch(() => null)
      .then((near) => {
        clearTimeout(giveUp)
        setPlace((current) => current ?? near ?? DEFAULT_PLACE)
      })
    return () => clearTimeout(giveUp)
  }, [place])

  // Keep the address bar naming the place on screen, without adding a history step for the first one.
  useEffect(() => {
    if (!place) return
    const wanted = searchFromPlace(place)
    if (window.location.search !== wanted && !samePlace(placeFromSearch(window.location.search), place)) {
      setAddress('replaceState', wanted)
    }
    write(LAST, place)
  }, [place])

  useEffect(() => {
    // Back and Forward change the place. A jump to a part of this page (#forecast) arrives here too,
    // with the place unchanged: then nothing is fetched again.
    const onBack = () => {
      const there = placeFromSearch(window.location.search)
      if (there) setPlace((current) => (samePlace(current, there) ? current : there))
    }
    window.addEventListener('popstate', onBack)
    return () => window.removeEventListener('popstate', onBack)
  }, [])

  const choose = useCallback((next) => {
    const clean = cleanPlace(next)
    if (!clean) return
    // The address bar always names the place on screen, so it is what a new choice is compared with.
    if (!samePlace(placeFromSearch(window.location.search), clean)) setAddress('pushState', searchFromPlace(clean))
    setPlace(clean)
    window.scrollTo({ top: 0 })
  }, [])

  return { place, choose }
}
