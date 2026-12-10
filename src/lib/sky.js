import { lightOf, sunElevation } from '../../shared/sun.js'

/**
 * How the page is lit for a place right now: the height of the sun there, the kind of light that
 * gives ("day", "low", "twilight" or "night"), the kind of sky from the current weather, and whether
 * the page below the sky band is light or dark. The page is dark when it is night at the place.
 */
export function readSky(data, nowMs) {
  const { lat, lon } = data.place
  const elevation = sunElevation(nowMs, lat, lon)
  const light = lightOf(elevation)
  return { elevation, light, sky: data.now.condition.sky, theme: light === 'night' ? 'dark' : 'light' }
}
