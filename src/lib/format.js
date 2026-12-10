// Turning readings into what a person reads. The server sends everything in metric
// (°C, m/s, metres, hPa, mm); this is the only place units are converted.

const MINUS = '−' // a real minus sign, the width of the digits

export const UNIT_NAMES = {
  metric: { temp: '°C', speed: 'km/h', distance: 'km', pressure: 'hPa', depth: 'mm' },
  imperial: { temp: '°F', speed: 'mph', distance: 'mi', pressure: 'inHg', depth: 'in' },
}

const isNumber = (value) => typeof value === 'number' && Number.isFinite(value)
const signed = (n) => (n < 0 ? MINUS + Math.abs(n) : String(n))

/** A temperature as a whole number in the chosen units. -0.4 is 0, not minus zero. */
export function degrees(celsius, units) {
  if (!isNumber(celsius)) return null
  const value = Math.round(units === 'imperial' ? (celsius * 9) / 5 + 32 : celsius)
  return value === 0 ? 0 : value
}

/** "−12°", or a dash when there is no reading. */
export function temp(celsius, units) {
  const value = degrees(celsius, units)
  return value === null ? '–' : `${signed(value)}°`
}

/** Wind speed, from metres a second: `{ value: 22, unit: 'km/h' }`. */
export function speed(metresPerSecond, units) {
  if (!isNumber(metresPerSecond)) return { value: null, unit: UNIT_NAMES[units].speed }
  return { value: Math.round(metresPerSecond * (units === 'imperial' ? 2.236936 : 3.6)), unit: UNIT_NAMES[units].speed }
}

/** How far you can see. OpenWeather never reports more than 10 km, so its top value reads "10 km or more". */
export function visibility(metres, units) {
  if (!isNumber(metres)) return '–'
  const capped = metres >= 10000
  if (units === 'imperial') {
    const miles = metres / 1609.344
    return capped ? '6 mi or more' : `${miles < 10 ? Math.round(miles * 10) / 10 : Math.round(miles)} mi`
  }
  if (capped) return '10 km or more'
  return metres < 1000 ? `${Math.round(metres / 10) * 10} m` : `${Math.round(metres / 100) / 10} km`
}

export function pressure(hectopascals, units) {
  if (!isNumber(hectopascals)) return '–'
  return units === 'imperial' ? `${(hectopascals * 0.0295299830714).toFixed(2)} inHg` : `${Math.round(hectopascals)} hPa`
}

/** Rain or melted snow, from millimetres. Less than a tenth of a millimetre reads as a trace. */
export function depth(millimetres, units) {
  if (!isNumber(millimetres) || millimetres <= 0) return null
  if (units === 'imperial') {
    const inches = millimetres / 25.4
    return inches < 0.01 ? 'a trace' : `${inches.toFixed(2)} in`
  }
  return millimetres < 0.1 ? 'a trace' : `${millimetres < 10 ? Math.round(millimetres * 10) / 10 : Math.round(millimetres)} mm`
}

/** A chance from 0 to 1 as "60%", to the nearest five because the forecast is no finer than that. */
export function chance(probability) {
  if (!isNumber(probability)) return null
  return `${Math.round((probability * 100) / 5) * 5}%`
}

const POINTS = [
  ['N', 'north'], ['NNE', 'north-north-east'], ['NE', 'north-east'], ['ENE', 'east-north-east'],
  ['E', 'east'], ['ESE', 'east-south-east'], ['SE', 'south-east'], ['SSE', 'south-south-east'],
  ['S', 'south'], ['SSW', 'south-south-west'], ['SW', 'south-west'], ['WSW', 'west-south-west'],
  ['W', 'west'], ['WNW', 'west-north-west'], ['NW', 'north-west'], ['NNW', 'north-north-west'],
]

/** The compass point a bearing falls on. Wind direction is where the wind comes from. */
export function compass(bearing) {
  if (!isNumber(bearing)) return null
  const [short, long] = POINTS[Math.round((((bearing % 360) + 360) % 360) / 22.5) % 16]
  return { short, long }
}

/**
 * The dew point in °C from temperature and relative humidity (the Magnus formula, with the
 * World Meteorological Organization's constants). It is worked out, not measured.
 */
export function dewPoint(celsius, humidity) {
  if (!isNumber(celsius) || !isNumber(humidity) || humidity <= 0) return null
  const gamma = Math.log(humidity / 100) + (17.62 * celsius) / (243.12 + celsius)
  return (243.12 * gamma) / (17.62 - gamma)
}

// ── Time at the place ──────────────────────────────────────────────────────
// Every time on the page is the place's own clock, not the visitor's. A Unix time is shifted by the
// place's offset and then formatted as if it were UTC.
const shifted = (unixSeconds, offsetSeconds) => new Date((unixSeconds + offsetSeconds) * 1000)
/** The visitor's language, if the browser names one that dates and names can be formatted in; Canadian English if not. */
function locale() {
  const wanted = (typeof navigator !== 'undefined' && navigator.language) || 'en-CA'
  try {
    return Intl.DateTimeFormat.supportedLocalesOf([wanted])[0] ?? 'en-CA'
  } catch {
    return 'en-CA' // a browser can report a tag that is not a language tag at all ("en-US@posix")
  }
}
const format = (options) => new Intl.DateTimeFormat(locale(), { timeZone: 'UTC', ...options })

/** "21:40" or "9:40 pm", whichever the visitor's language uses. */
export const clock = (unixSeconds, offsetSeconds) => format({ hour: 'numeric', minute: '2-digit' }).format(shifted(unixSeconds, offsetSeconds))
/** "21" or "9 pm": for chart axes. */
export const hourLabel = (unixSeconds, offsetSeconds) => format({ hour: 'numeric' }).format(shifted(unixSeconds, offsetSeconds))
/** "Thursday" */
export const weekday = (unixSeconds, offsetSeconds) => format({ weekday: 'long' }).format(shifted(unixSeconds, offsetSeconds))
/** "Thu 20 Nov" (the order follows the visitor's language) */
export const shortDate = (unixSeconds, offsetSeconds) => format({ weekday: 'short', day: 'numeric', month: 'short' }).format(shifted(unixSeconds, offsetSeconds))
/** "Thu" */
export const shortDay = (unixSeconds, offsetSeconds) => format({ weekday: 'short' }).format(shifted(unixSeconds, offsetSeconds))
/** "20 Nov" or "Nov 20" */
export const monthDay = (unixSeconds, offsetSeconds) => format({ day: 'numeric', month: 'short' }).format(shifted(unixSeconds, offsetSeconds))
/** The Unix seconds of noon UTC on a calendar date ("2026-11-20"): a safe moment for naming that day. */
export const dateToUnix = (date) => Date.parse(`${date}T12:00:00Z`) / 1000

/** "9 h 31 min" */
export function duration(milliseconds) {
  if (!isNumber(milliseconds)) return null
  const minutes = Math.round(milliseconds / 60000)
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return h === 0 ? `${m} min` : m === 0 ? `${h} h` : `${h} h ${m} min`
}

/** A country code as a name in the visitor's language ("CA" is "Canada"). */
export function countryName(code) {
  if (!code) return ''
  try {
    return new Intl.DisplayNames([locale()], { type: 'region' }).of(code.toUpperCase()) || code
  } catch {
    return code
  }
}
