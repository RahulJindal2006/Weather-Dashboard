// Where the sun is in the sky, for any place and moment. This is the low-precision method from the
// Astronomical Almanac (good to about a hundredth of a degree for this century), which is far more than a
// drawing of the sun's path needs. Nothing here comes from the weather service: it is arithmetic on the
// date, the latitude and the longitude.

const RAD = Math.PI / 180
export const DAY_MS = 86400000

// The sun's centre is this far below the horizon at sunrise and sunset: its own radius plus the
// bending of light by the air. It is the figure almanacs use.
export const HORIZON = -0.833

/** Where the sun is among the stars at `ms`, and how far the Earth has turned: all in radians. */
function sunAmongStars(ms) {
  const d = ms / DAY_MS + 2440587.5 - 2451545.0 // days since noon on 1 January 2000
  const anomaly = (357.529 + 0.98560028 * d) * RAD
  const meanLongitude = 280.459 + 0.98564736 * d
  const longitude = (meanLongitude + 1.915 * Math.sin(anomaly) + 0.02 * Math.sin(2 * anomaly)) * RAD
  const tilt = (23.439 - 0.00000036 * d) * RAD
  const rightAscension = Math.atan2(Math.cos(tilt) * Math.sin(longitude), Math.cos(longitude))
  const declination = Math.asin(Math.sin(tilt) * Math.sin(longitude))
  const sidereal = (18.697374558 + 24.06570982441908 * d) * 15 * RAD // the turn of the Earth, at Greenwich
  return { rightAscension, declination, sidereal }
}

/** The sun's height above the horizon in degrees (negative when it is below) at `ms` (Unix milliseconds). */
export function sunElevation(ms, lat, lon) {
  const { rightAscension, declination, sidereal } = sunAmongStars(ms)
  const hourAngle = sidereal + lon * RAD - rightAscension
  const phi = lat * RAD
  const sine = Math.sin(phi) * Math.sin(declination) + Math.cos(phi) * Math.cos(declination) * Math.cos(hourAngle)
  return Math.asin(Math.max(-1, Math.min(1, sine))) / RAD
}

/** The place on Earth where the sun is straight overhead at `ms`: `{ lat, lon }` in degrees. */
export function subsolarPoint(ms) {
  const { rightAscension, declination, sidereal } = sunAmongStars(ms)
  const turn = (((rightAscension - sidereal) / RAD + 180) % 360 + 360) % 360 // 0 to 360, with 180 at Greenwich
  return { lat: declination / RAD, lon: turn - 180 }
}

/** The Unix milliseconds of the local midnight that began the day `ms` falls in, for a place `offsetSeconds` from UTC. */
export function startOfLocalDay(ms, offsetSeconds) {
  const shift = offsetSeconds * 1000
  return Math.floor((ms + shift) / DAY_MS) * DAY_MS - shift
}

/** The sun's height every `stepMinutes` through the 24 hours from `dayStart`: `[{ t, elevation }]`. */
export function sunPath(dayStart, lat, lon, stepMinutes = 10) {
  const points = []
  const step = stepMinutes * 60000
  for (let t = dayStart; t <= dayStart + DAY_MS; t += step) points.push({ t, elevation: sunElevation(t, lat, lon) })
  return points
}

// The moment between `a` and `b` (the sun on opposite sides of `level`) at which it crosses, to the second.
function crossing(a, b, lat, lon, level) {
  let low = a
  let high = b
  const rising = sunElevation(a, lat, lon) < level
  while (high - low > 1000) {
    const mid = (low + high) / 2
    if (sunElevation(mid, lat, lon) < level === rising) low = mid
    else high = mid
  }
  return Math.round((low + high) / 2)
}

/**
 * The day's sunrise, sunset and highest point, worked out from the sun's path.
 * `sunrise` and `sunset` are null when the sun does not cross the horizon that day; `polar` then says
 * whether it stays up ("day") or down ("night").
 */
export function sunDay(dayStart, lat, lon) {
  const path = sunPath(dayStart, lat, lon, 5)
  let sunrise = null
  let sunset = null
  let noon = path[0]
  for (let i = 1; i < path.length; i += 1) {
    const before = path[i - 1]
    const after = path[i]
    if (after.elevation > noon.elevation) noon = after
    if (sunrise === null && before.elevation < HORIZON && after.elevation >= HORIZON) sunrise = crossing(before.t, after.t, lat, lon, HORIZON)
    if (before.elevation >= HORIZON && after.elevation < HORIZON) sunset = crossing(before.t, after.t, lat, lon, HORIZON)
  }
  const up = path.filter((point) => point.elevation >= HORIZON).length
  const polar = up === path.length ? 'day' : up === 0 ? 'night' : null
  let daylight = null
  if (polar === 'day') daylight = DAY_MS
  else if (polar === 'night') daylight = 0
  else if (sunrise !== null && sunset !== null && sunset > sunrise) daylight = sunset - sunrise
  return { sunrise, sunset, noon: { t: noon.t, elevation: noon.elevation }, daylight, polar }
}

/**
 * What the light is like for a given height of the sun:
 * "day", "low" (up, but within six degrees of the horizon), "twilight" (down, sky still lit) or "night".
 * Six degrees below the horizon is where civil twilight ends.
 */
export function lightOf(elevation) {
  if (elevation > 6) return 'day'
  if (elevation >= HORIZON) return 'low'
  if (elevation > -6) return 'twilight'
  return 'night'
}

/**
 * The stretches of a path (`[{ t, elevation }]`) that are at or above `level` degrees, each cut cleanly
 * at the moment it crosses that level. A day can hold more than one: where the clock is far from the
 * sun, daylight can straddle midnight.
 */
export function stretchesAbove(path, level) {
  const runs = []
  let run = null
  path.forEach((point, i) => {
    const inside = point.elevation >= level
    const before = path[i - 1]
    if (before && inside !== before.elevation >= level) {
      const share = (level - before.elevation) / (point.elevation - before.elevation)
      const cut = { t: before.t + (point.t - before.t) * share, elevation: level }
      if (inside) run = [cut]
      else {
        run.push(cut)
        runs.push(run)
        run = null
      }
    }
    if (inside) {
      run ??= []
      run.push(point)
    }
  })
  if (run) runs.push(run)
  return runs
}
