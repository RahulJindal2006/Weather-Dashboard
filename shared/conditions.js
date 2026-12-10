// OpenWeather describes the weather with a numeric condition code
// (https://openweathermap.org/weather-conditions). This turns a code into the few kinds the page draws
// and colours, and ranks them so a day can be summed up by the weather that matters most.

/** kind: what to draw. sky: which family of sky colour. weight: how much it matters (higher wins). */
const KINDS = {
  thunder: { sky: 'storm', weight: 7 },
  'heavy-rain': { sky: 'rain', weight: 6 },
  snow: { sky: 'snow', weight: 6 },
  sleet: { sky: 'snow', weight: 5 },
  rain: { sky: 'rain', weight: 4 },
  drizzle: { sky: 'rain', weight: 3 },
  wind: { sky: 'overcast', weight: 3 },
  fog: { sky: 'fog', weight: 2 },
  haze: { sky: 'fog', weight: 2 },
  overcast: { sky: 'overcast', weight: 1 },
  clouds: { sky: 'cloudy', weight: 1 },
  scattered: { sky: 'clear', weight: 0.5 }, // up to half the sky in cloud: still a blue sky
  few: { sky: 'clear', weight: 0.25 },
  clear: { sky: 'clear', weight: 0 },
}

export function kindOf(id) {
  const code = Number(id)
  if (code >= 200 && code < 300) return 'thunder'
  if (code >= 300 && code < 400) return 'drizzle'
  if (code === 511) return 'sleet' // freezing rain
  if (code >= 502 && code <= 504) return 'heavy-rain'
  if (code === 522 || code === 531) return 'heavy-rain' // heavy and ragged showers
  if (code >= 500 && code < 600) return 'rain'
  if (code >= 611 && code <= 616) return 'sleet' // sleet, and rain mixed with snow
  if (code >= 600 && code < 700) return 'snow'
  if (code === 701 || code === 741) return 'fog' // mist, fog
  if (code === 771 || code === 781) return 'wind' // squalls, tornado
  if (code >= 700 && code < 800) return 'haze' // smoke, haze, dust, sand, ash
  if (code === 800) return 'clear'
  if (code === 801) return 'few'
  if (code === 802) return 'scattered'
  if (code === 803) return 'clouds'
  if (code === 804) return 'overcast'
  return 'clouds'
}

export const skyOf = (kind) => KINDS[kind]?.sky ?? 'cloudy'
export const weightOf = (kind) => KINDS[kind]?.weight ?? 0
/** Falling water or ice: the kinds a person plans around. */
export const isWet = (kind) => ['thunder', 'heavy-rain', 'rain', 'drizzle', 'snow', 'sleet'].includes(kind)

/** "broken clouds" becomes "Broken clouds". OpenWeather's own words are kept. */
export function sentence(text) {
  const clean = String(text || '').trim()
  return clean ? clean[0].toUpperCase() + clean.slice(1) : ''
}
