import { skyColours } from './palette.js'

// From a weather reading to what the sky renderer draws: colours, cloud, wind, what is falling.

export const RAIN = { drizzle: 0.35, rain: 0.62, 'heavy-rain': 1, thunder: 0.9, sleet: 0.4 }
export const SNOW = { snow: 0.85, sleet: 0.45 }
export const FOG = { fog: 1, haze: 0.6 }
// When a reading has no cloud figure, the kind of weather stands in for one.
export const COVER = { clear: 0.04, few: 0.18, scattered: 0.4, clouds: 0.7, overcast: 1, drizzle: 0.9, rain: 0.95, 'heavy-rain': 1, thunder: 1, snow: 0.95, sleet: 0.95, fog: 0.85, haze: 0.5, wind: 0.6 }

const clamp = (value, low, high) => Math.max(low, Math.min(high, value))
const mix = (a, b, t) => a.map((value, i) => value + (b[i] - value) * t)
const times = (a, k) => a.map((value) => value * k)
const smooth = (low, high, value) => {
  const t = clamp((value - low) / (high - low), 0, 1)
  return t * t * (3 - 2 * t)
}

const WHITE = [0.86, 0.93, 1] // cloud in sunlight, a touch cool so that thin cloud on blue stays blue
const SUN_HIGH = [1, 0.96, 0.86]
const SUN_LOW = [1, 0.7, 0.36]
const PALE_DAY = [0.8, 0.9, 1] // the sky around a high sun pales toward this
const PALE_LOW = [0.5, 0.6, 0.55] // and around a low one toward this, so blue meets gold without passing through purple

/**
 * `now` is the current reading (`condition.kind`, `condition.sky`, `clouds`, `wind`), `elevation`
 * the sun's height in degrees, `sun` where it is drawn in the picture (`[x, y]` in CSS pixels; under
 * the picture's bottom edge when it is down), `calm` how far across the words reach (0 to 1), `calmTop`
 * how far down from the top a row of words runs right across (CSS pixels), and `lift` how much brighter
 * than the rest the sky may be around the sun (1 where no words go near it).
 */
export function skyLook({ now, elevation, sun, calm = 0.5, calmTop = 0, lift = 1, seed = 1 }) {
  const kind = now.condition.kind
  const colours = skyColours(now.condition.sky, elevation)
  const cover = clamp(typeof now.clouds === 'number' ? now.clouds / 100 : (COVER[kind] ?? 0.5), 0, 1)
  const day = smooth(-6, 8, elevation)
  const fog = FOG[kind] ?? 0
  const rain = RAIN[kind] ?? 0
  const snow = SNOW[kind] ?? 0

  // Heavy cloud is a grey sheet with dark undersides; fair-weather cloud is white with pale shade.
  const thick = clamp(smooth(0.5, 0.95, cover) * (0.7 + 0.3 * Math.max(rain, kind === 'thunder' ? 1 : 0)), 0, 1)
  const litDay = mix(colours.low, WHITE, 0.92 - 0.6 * thick)
  const shadeDay = times(mix(colours.low, WHITE, 0.4 * (1 - thick)), 1 - 0.45 * thick)
  const cloudLit = mix(times(colours.low, 1.12), litDay, day)
  const cloudShade = mix(times(colours.low, 0.74), shadeDay, day)

  // The sun's light: strongest in a clear sky with the sun up; an afterglow on the horizon through twilight.
  const up = smooth(-1.5, 6, elevation)
  const after = smooth(-12, -1, elevation) * (1 - up)
  const glow = (0.5 * up + 0.3 * after) * (1 - 0.8 * cover) * (1 - 0.6 * fog)
  const warm = 1 - smooth(1, 14, elevation)
  const dim = 0.4 + 0.6 * smooth(-8, 4, elevation)
  const glowCol = times(mix(SUN_HIGH, SUN_LOW, warm), dim)
  const hazeCol = times(mix(mix(colours.low, PALE_DAY, 0.55), PALE_LOW, warm), dim)

  // Wind: the bearing is where it comes from, so the cloud goes the other way. The picture looks north, so
  // east is to the right and north is toward the horizon. (The field's own offset runs against the motion.)
  const speed = clamp(now.wind?.speed ?? 2, 0, 25)
  const bearing = (((now.wind?.deg ?? 270) + 180) * Math.PI) / 180
  const drift = 0.0035 + speed * 0.0022
  const wind = [-Math.sin(bearing) * drift, -Math.cos(bearing) * drift * 0.5]

  return {
    top: colours.top,
    low: colours.low,
    hazeCol,
    glowCol,
    glow,
    core: smooth(-0.8, 0.5, elevation) * (1 - smooth(0.55, 0.95, cover)),
    warm,
    sun,
    cover,
    cloudLit,
    cloudShade,
    wind,
    rain,
    snow,
    fog,
    stars: (1 - smooth(-9, -3, elevation)) * (1 - 0.9 * cover),
    calm,
    calmTop,
    capL: 0.172,
    capR: 0.27,
    lift,
    seed,
  }
}
