import { useCallback, useEffect, useState } from 'react'
import { createPlace, deletePlace, getGlances, listPlaces, renamePlace } from '../api.js'

/**
 * The places this browser has saved, kept in the database through the API.
 * `status` is "off" when the server has no database, "loading", "ready" or "error".
 * save, rename and remove return a promise that rejects with the API's error.
 */
export function usePlaces(enabled) {
  const [places, setPlaces] = useState([])
  const [status, setStatus] = useState('loading')
  const [round, setRound] = useState(0)

  useEffect(() => {
    if (!enabled) return undefined
    const controller = new AbortController()
    listPlaces(controller.signal)
      .then((result) => {
        setPlaces(result.places)
        setStatus('ready')
      })
      .catch(() => !controller.signal.aborted && setStatus('error'))
    return () => controller.abort()
  }, [enabled, round])

  const reload = useCallback(() => setRound((n) => n + 1), [])

  const save = useCallback(
    async (place) => {
      try {
        const { place: saved } = await createPlace({ name: place.name, state: place.state, country: place.country, lat: place.lat, lon: place.lon })
        setPlaces((list) => [...list, saved])
        return saved
      } catch (error) {
        if (error.code === 'already_saved') reload() // this browser's list is out of date: fetch it again
        throw error
      }
    },
    [reload],
  )

  const rename = useCallback(async (id, label) => {
    const { place } = await renamePlace(id, label)
    setPlaces((list) => list.map((item) => (item.id === id ? place : item)))
    return place
  }, [])

  const remove = useCallback(
    async (id) => {
      try {
        await deletePlace(id)
      } catch (error) {
        if (error.code !== 'no_such_place') throw error // already gone is as good as removed
      }
      setPlaces((list) => list.filter((item) => item.id !== id))
    },
    [],
  )

  return { places: enabled ? places : [], status: enabled ? status : 'off', save, rename, remove, reload }
}

const GLANCE_MS = 10 * 60000

/** The temperature and sky at each saved place right now, by place id. A place with no reading is absent. */
export function useGlances(places) {
  const key = places.map((place) => `${place.id}:${place.lat},${place.lon}`).join(';')
  const [glances, setGlances] = useState({})
  const [round, setRound] = useState(0)

  useEffect(() => {
    if (!key) return undefined
    const list = key.split(';').map((part) => {
      const [id, at] = part.split(':')
      const [lat, lon] = at.split(',').map(Number)
      return { id, lat, lon }
    })
    const controller = new AbortController()
    getGlances(list, controller.signal)
      .then((result) => {
        const next = {}
        result.glances.forEach((glance, i) => {
          if (glance.ok) next[list[i].id] = glance
        })
        setGlances(next)
      })
      .catch(() => {}) // a saved place without its temperature is still a saved place
    return () => controller.abort()
  }, [key, round])

  useEffect(() => {
    const timer = setInterval(() => document.visibilityState === 'visible' && setRound((n) => n + 1), GLANCE_MS)
    return () => clearInterval(timer)
  }, [])

  return key ? glances : {}
}
