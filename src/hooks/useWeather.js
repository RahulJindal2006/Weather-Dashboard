import { useCallback, useEffect, useRef, useState } from 'react'
import { getWeather } from '../api.js'

const REFRESH_MS = 10 * 60000

/**
 * The weather for a place.
 *   data     the weather for this place, or null while it is being fetched
 *   error    why it could not be fetched, if it could not
 *   last     `{ place, data }` for the last weather that did arrive, whatever the place: the page keeps
 *            showing it while the next place loads, so nothing blinks away
 * It is fetched again every ten minutes, and when the page is looked at after longer than that: the tab
 * brought to the front, or (`onShow`) the page around a framed dashboard putting it back on show.
 */
export function useWeather(place, onShow = true) {
  const [loaded, setLoaded] = useState({ place: null, data: null, error: null })
  const [last, setLast] = useState(null)
  const [round, setRound] = useState(0)
  const loadedAt = useRef(0)
  const showing = useRef(onShow)
  useEffect(() => {
    showing.current = onShow
  }, [onShow])

  useEffect(() => {
    if (!place) return undefined
    const controller = new AbortController()
    getWeather(place, controller.signal)
      .then((data) => {
        loadedAt.current = Date.now()
        setLoaded({ place, data, error: null })
        setLast({ place, data })
      })
      .catch((error) => {
        if (controller.signal.aborted) return
        // If a refresh fails, keep what is on screen for this place; show the error only when there is nothing.
        setLoaded((current) => (current.place === place && current.data ? current : { place, data: null, error }))
      })
    return () => controller.abort()
  }, [place, round])

  useEffect(() => {
    const again = () => setRound((n) => n + 1)
    // nothing is fetched for a page nobody can see: a tab at the back, or a framed dashboard that is put away
    const seen = () => document.visibilityState === 'visible' && showing.current
    const timer = setInterval(() => seen() && again(), REFRESH_MS)
    const onLook = () => seen() && Date.now() - loadedAt.current > REFRESH_MS && again()
    document.addEventListener('visibilitychange', onLook)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onLook)
    }
  }, [])

  useEffect(() => {
    if (onShow && loadedAt.current && Date.now() - loadedAt.current > REFRESH_MS) setRound((n) => n + 1)
  }, [onShow])

  const reload = useCallback(() => {
    setLoaded({ place: null, data: null, error: null })
    setRound((n) => n + 1)
  }, [])

  const mine = loaded.place === place
  return {
    data: mine ? loaded.data : null,
    error: mine ? loaded.error : null,
    loading: Boolean(place) && !(mine && (loaded.data || loaded.error)),
    last,
    reload,
  }
}
