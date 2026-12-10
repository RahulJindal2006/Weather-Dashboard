// The colour of a temperature. Cold is blue, mild is a neutral grey and hot is red, so colour only
// speaks up when the weather is at one end or the other. The mix between two stops is done in OKLab,
// where halfway between two colours looks halfway.

// [°C, colour] for a light page and for a dark one.
const STOPS = {
  light: [
    [-25, '#1B2F8F'],
    [-10, '#1F5FD1'],
    [0, '#3B8AD6'],
    [9, '#6C8494'],
    [17, '#8C8179'],
    [24, '#D9643F'],
    [32, '#CC3A2B'],
    [42, '#8F1A2B'],
  ],
  dark: [
    [-25, '#5B8DEF'],
    [-10, '#62A0F0'],
    [0, '#7FBCF2'],
    [9, '#9FB3C2'],
    [17, '#BDB3AC'],
    [24, '#F08A66'],
    [32, '#F0604E'],
    [42, '#E0445A'],
  ],
}

const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
const toGamma = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055)

function hexToOklab(hex) {
  const r = toLinear(parseInt(hex.slice(1, 3), 16) / 255)
  const g = toLinear(parseInt(hex.slice(3, 5), 16) / 255)
  const b = toLinear(parseInt(hex.slice(5, 7), 16) / 255)
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s]
}

function oklabToHex([L, a, b]) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  const channel = (value) => Math.round(Math.max(0, Math.min(1, toGamma(value))) * 255).toString(16).padStart(2, '0')
  return `#${channel(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s)}${channel(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s)}${channel(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s)}`
}

const LAB = Object.fromEntries(Object.entries(STOPS).map(([theme, stops]) => [theme, stops.map(([at, hex]) => [at, hexToOklab(hex)])]))

/** The colour for a temperature in °C, as "#rrggbb". `theme` is "light" or "dark". */
export function tempColor(celsius, theme = 'light') {
  const stops = LAB[theme] ?? LAB.light
  if (!(celsius > stops[0][0])) return oklabToHex(stops[0][1])
  for (let i = 1; i < stops.length; i += 1) {
    const [at, lab] = stops[i]
    if (celsius <= at) {
      const [before, from] = stops[i - 1]
      const t = (celsius - before) / (at - before)
      return oklabToHex(from.map((value, k) => value + (lab[k] - value) * t))
    }
  }
  return oklabToHex(stops.at(-1)[1])
}

/** The temperatures at which the scale changes direction: where a gradient needs a stop to follow it. */
export const TEMP_STOPS = STOPS.light.map(([at]) => at)
