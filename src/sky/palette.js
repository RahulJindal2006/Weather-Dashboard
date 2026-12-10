// The colours of the sky. One mid-tone for each kind of sky in each kind of light, chosen so that
// white text on any of them passes WCAG AA (the palette's generator checked each at 4.67 to 1 or
// better). Everything the page tints from the weather starts here: the header, the hero's rendered
// sky, the strip of sky over the forecast, the small chips beside saved places.

const MID = {
  clear: { day: '#1e64c4', low: '#0e52ab', twilight: '#033a82', night: '#01204d' },
  cloudy: { day: '#3c6ca5', low: '#2e5b90', twilight: '#1d416b', night: '#0e253f' },
  overcast: { day: '#57708a', low: '#485f76', twilight: '#314356', night: '#1b2632' },
  rain: { day: '#3e6783', low: '#2f5670', twilight: '#203f54', night: '#0f2330' },
  storm: { day: '#3e4c65', low: '#303c52', twilight: '#283244', night: '#111723' },
  snow: { day: '#53798f', low: '#44677c', twilight: '#2b4858', night: '#182a34' },
  fog: { day: '#65727c', low: '#55616a', twilight: '#3a444b', night: '#21272c' },
}

export const SKIES = Object.keys(MID)
export const LIGHTS = ['day', 'low', 'twilight', 'night']

// ── Colour arithmetic (OKLab, where halfway between two colours looks halfway) ──────────────────
const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
const toGamma = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055)

export function hexToRgb(hex) {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
}

export function rgbToHex(rgb) {
  return `#${rgb.map((c) => Math.round(Math.max(0, Math.min(1, c)) * 255).toString(16).padStart(2, '0')).join('')}`
}

function rgbToLab([r, g, b]) {
  const [lr, lg, lb] = [toLinear(r), toLinear(g), toLinear(b)]
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb)
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb)
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb)
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s]
}

function labToRgb([L, a, b]) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s].map((c) => toGamma(Math.max(0, Math.min(1, c))))
}

const mixLab = (a, b, t) => a.map((value, i) => value + (b[i] - value) * t)

/** Relative luminance (WCAG) of an sRGB colour given as `[r, g, b]` in 0..1. */
export function luminance([r, g, b]) {
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b)
}

/**
 * A colour made lighter or darker: `amount` is added to OKLab lightness, chroma scaled by `chroma`, and
 * the hue turned by `turn` degrees. Very dark blues drift toward violet as they darken; the hue is held
 * at blue (never past 262 degrees), and nothing goes to pure black.
 */
function shade(rgb, amount, chroma = 1, turn = 0) {
  const [L, a, b] = rgbToLab(rgb)
  const C = Math.hypot(a, b) * chroma
  let degrees = ((Math.atan2(b, a) * 180) / Math.PI + turn + 360) % 360
  if (degrees > 262 && degrees < 330) degrees = 262
  const hue = (degrees * Math.PI) / 180
  return labToRgb([Math.max(0.1, Math.min(1, L + amount)), C * Math.cos(hue), C * Math.sin(hue)])
}

/** A colour darkened, if need be, until white text on it passes `ratio` to 1. */
function holdContrast(rgb, ratio = 4.6) {
  let out = rgb
  for (let i = 0; i < 24 && 1.05 / (luminance(out) + 0.05) < ratio; i += 1) out = shade(out, -0.012)
  return out
}

const LAB = Object.fromEntries(SKIES.map((sky) => [sky, Object.fromEntries(LIGHTS.map((light) => [light, rgbToLab(hexToRgb(MID[sky][light]))]))]))

// The sun's height at which each kind of light is at its fullest. Between two of them the colours blend.
const ANCHORS = [
  [-10, 'night'],
  [-3.5, 'twilight'],
  [2.5, 'low'],
  [11, 'day'],
]

/** The mid-tone for a kind of sky with the sun `elevation` degrees up, blended between the kinds of light. */
function midAt(sky, elevation) {
  const table = LAB[sky] ?? LAB.cloudy
  if (elevation <= ANCHORS[0][0]) return table.night
  for (let i = 1; i < ANCHORS.length; i += 1) {
    const [at, light] = ANCHORS[i]
    if (elevation <= at) {
      const [before, from] = ANCHORS[i - 1]
      return mixLab(table[from], table[light], (elevation - before) / (at - before))
    }
  }
  return table.day
}

/**
 * Every colour drawn for one sky: `{ top, mid, low, ground, bands }` as `[r, g, b]` in 0..1.
 *   top     the zenith, and the header's ground
 *   mid     the palette's own tone
 *   low     at the horizon: lighter, as far as white text allows
 *   ground  the land under the horizon
 *   bands   the three twilights of the sun diagram, stepping from the horizon down to the ground
 */
export function skyColours(sky, elevation) {
  const midLab = midAt(sky, elevation)
  const mid = labToRgb(midLab)
  const bright = Math.max(0, Math.min(1, (elevation + 6) / 16)) // 0 at night, 1 in full day
  const top = shade(mid, -0.105 - 0.02 * bright, 1.06, -7) // overhead the blue deepens toward azure, away from indigo
  const low = holdContrast(shade(mid, 0.035 + 0.03 * bright, 0.94))
  const ground = shade(mid, -0.21 - 0.06 * bright, 0.66, -5) // the land: the sky's colour, far darker and much greyer
  const groundLab = rgbToLab(ground)
  const lowLab = rgbToLab(shade(mid, -0.03))
  const bands = [0.45, 0.7, 0.9].map((t) => labToRgb(mixLab(lowLab, groundLab, t)))
  return { top, mid, low, ground, bands }
}

/** The same, for one of the four named kinds of light. */
export function skyColoursFor(sky, light) {
  const elevation = { day: 30, low: 2.5, twilight: -3.5, night: -30 }[light] ?? 30
  return skyColours(sky, elevation)
}

export const css = (rgb) => rgbToHex(rgb)
