import { AQI_NAMES, POLLUTANTS, levelOf } from '../../shared/aqi.js'
import { isWet, kindOf, sentence, skyOf, weightOf } from '../../shared/conditions.js'
import { HttpError } from './errors.js'

// Turns OpenWeather's replies into the one shape the page uses. Everything is metric here
// (°C, m/s, hPa, metres, mm); the page converts for display. Nothing is estimated or filled in:
// a reading OpenWeather did not send is null.

const num = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : null)
const tenth = (value) => (value === null ? null : Math.round(value * 10) / 10)
const hundredth = (value) => Math.round(value * 100) / 100
const clamp01 = (value) => Math.max(0, Math.min(1, num(value) ?? 0))
const mean = (values) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : null)
const unreadable = () => new HttpError(502, 'weather_unavailable', 'OpenWeather sent a reply that could not be read.')

/** The calendar date ("2026-11-20") at a place `offset` seconds from UTC, for a Unix time in seconds. */
export const localDate = (unix, offset) => new Date((unix + offset) * 1000).toISOString().slice(0, 10)

function condition(weather, isDay) {
  const first = Array.isArray(weather) ? weather[0] : null
  const id = num(first?.id) ?? 803
  const kind = kindOf(id)
  return { id, kind, sky: skyOf(kind), text: sentence(first?.description), isDay }
}

function wind(raw) {
  return { speed: tenth(num(raw?.speed) ?? 0), deg: num(raw?.deg), gust: tenth(num(raw?.gust)) }
}

/** Current conditions, from /data/2.5/weather. */
export function normalizeNow(current) {
  const temp = num(current?.main?.temp)
  const time = num(current?.dt)
  if (temp === null || time === null) throw unreadable()
  const sunrise = num(current.sys?.sunrise)
  const sunset = num(current.sys?.sunset)
  const icon = current.weather?.[0]?.icon
  // OpenWeather marks night in the icon name ("04n"). Where it does not, compare with sunrise and sunset.
  const isDay = typeof icon === 'string' && /[dn]$/.test(icon) ? icon.endsWith('d') : sunrise !== null && sunset !== null ? time >= sunrise && time < sunset : true
  return {
    time,
    temp: tenth(temp),
    feelsLike: tenth(num(current.main.feels_like)),
    condition: condition(current.weather, isDay),
    humidity: num(current.main.humidity),
    pressure: num(current.main.sea_level) ?? num(current.main.pressure),
    visibility: num(current.visibility),
    clouds: num(current.clouds?.all),
    wind: wind(current.wind),
    rain: hundredth(num(current.rain?.['1h']) ?? 0), // mm in the last hour
    snow: hundredth(num(current.snow?.['1h']) ?? 0),
    sunrise,
    sunset,
  }
}

/** One three-hour step of the forecast, from /data/2.5/forecast. */
function normalizeStep(step) {
  const temp = num(step?.main?.temp)
  const time = num(step?.dt)
  if (temp === null || time === null) return null
  return {
    time,
    temp: tenth(temp),
    feelsLike: tenth(num(step.main.feels_like)),
    condition: condition(step.weather, step.sys?.pod !== 'n'),
    pop: clamp01(step.pop), // chance of rain or snow, 0 to 1
    rain: hundredth(num(step.rain?.['3h']) ?? 0), // mm over the three hours
    snow: hundredth(num(step.snow?.['3h']) ?? 0),
    clouds: num(step.clouds?.all),
    humidity: num(step.main.humidity),
    wind: wind(step.wind),
  }
}

// The weather that sums a day up. Rain, snow or thunder in at least a quarter of the day's steps wins,
// heaviest first, because that is what a person plans around; otherwise it is whatever was most common.
// Daytime steps are used where there are enough of them.
function summarise(steps, fallback) {
  const daytime = steps.filter((step) => step.condition.isDay)
  const pool = daytime.length >= 2 ? daytime : steps
  if (pool.length === 0) return fallback
  const tally = new Map()
  for (const { condition: c } of pool) {
    const entry = tally.get(c.kind) ?? { count: 0, texts: new Map(), ids: new Map() }
    entry.count += 1
    entry.texts.set(c.text, (entry.texts.get(c.text) ?? 0) + 1)
    entry.ids.set(c.id, (entry.ids.get(c.id) ?? 0) + 1)
    tally.set(c.kind, entry)
  }
  const kinds = [...tally.entries()]
  const wet = kinds
    .filter(([kind, entry]) => isWet(kind) && entry.count / pool.length >= 0.25)
    .sort((a, b) => weightOf(b[0]) - weightOf(a[0]) || b[1].count - a[1].count)
  const [kind, entry] = wet[0] ?? kinds.sort((a, b) => b[1].count - a[1].count || weightOf(b[0]) - weightOf(a[0]))[0]
  const commonest = (map) => [...map.entries()].sort((a, b) => b[1] - a[1])[0][0]
  return { id: commonest(entry.ids), kind, sky: skyOf(kind), text: commonest(entry.texts), isDay: pool.some((step) => step.condition.isDay) }
}

/**
 * The forecast grouped into the place's own calendar days: today (what is left of it, with the
 * current reading counted in) and each later day the forecast covers nearly all of.
 */
export function groupDays(now, hours, offset) {
  const today = localDate(now.time, offset)
  const byDate = new Map([[today, []]])
  for (const hour of hours) {
    const date = localDate(hour.time, offset)
    if (!byDate.has(date)) byDate.set(date, [])
    byDate.get(date).push(hour)
  }
  const days = []
  for (const date of [...byDate.keys()].sort()) {
    const steps = byDate.get(date)
    const isToday = date === today
    if (date < today) continue
    // A full day is eight steps. The forecast's last day is usually cut short, and a high and a low
    // taken from a few hours of it would mislead.
    if (!isToday && steps.length < 6) continue
    const temps = steps.map((step) => step.temp)
    const winds = steps.map((step) => step.wind.speed)
    const damp = steps.map((step) => step.humidity).filter((value) => value !== null)
    if (isToday) {
      temps.push(now.temp)
      winds.push(now.wind.speed)
    }
    days.push({
      date,
      isToday,
      steps: steps.length,
      min: Math.min(...temps),
      max: Math.max(...temps),
      pop: steps.length ? Math.max(...steps.map((step) => step.pop)) : null,
      rain: tenth(steps.reduce((sum, step) => sum + step.rain, 0)),
      snow: tenth(steps.reduce((sum, step) => sum + step.snow, 0)),
      windMax: Math.max(...winds),
      humidity: damp.length ? Math.round(mean(damp)) : isToday ? now.humidity : null,
      condition: summarise(steps, now.condition),
    })
  }
  return days.slice(0, 6)
}

/** Air quality, from /data/2.5/air_pollution. Null when there is no reading. */
export function normalizeAir(raw) {
  const entry = raw?.list?.[0]
  const aqi = entry?.main?.aqi
  if (![1, 2, 3, 4, 5].includes(aqi)) return null
  const components = {}
  const levels = {}
  for (const { key } of POLLUTANTS) {
    const value = num(entry.components?.[key])
    if (value === null) continue
    components[key] = value
    levels[key] = levelOf(key, value)
  }
  return { aqi, name: AQI_NAMES[aqi], time: num(entry.dt), components, levels }
}

/** Everything the dashboard shows for one place. */
export function normalizeWeather({ current, forecast, air }) {
  const now = normalizeNow(current)
  if (!Array.isArray(forecast?.list)) throw unreadable()
  const hours = forecast.list.map(normalizeStep).filter(Boolean)
  const utcOffset = num(current.timezone) ?? num(forecast.city?.timezone) ?? 0
  return {
    place: {
      name: current.name || forecast.city?.name || '',
      country: current.sys?.country || forecast.city?.country || '',
      lat: num(current.coord?.lat),
      lon: num(current.coord?.lon),
      utcOffset,
    },
    now,
    hours,
    days: groupDays(now, hours, utcOffset),
    air: normalizeAir(air),
  }
}

/** The little that a saved place shows next to its name. */
export function normalizeGlance(current) {
  const now = normalizeNow(current)
  return { temp: now.temp, condition: now.condition, time: now.time, utcOffset: num(current.timezone) ?? 0 }
}

const coord = (value) => Math.round(Number(value) * 10000) / 10000

/** A place as OpenWeather's geocoder gives it. */
export function placeFromOpenWeather(item) {
  const lat = Number(item?.lat)
  const lon = Number(item?.lon)
  if (!item?.name || !Number.isFinite(lat) || !Number.isFinite(lon)) return null
  return { name: String(item.name), state: item.state ? String(item.state) : '', country: item.country ? String(item.country) : '', lat: coord(lat), lon: coord(lon) }
}

/** A place as Nominatim gives it (format=jsonv2 with addressdetails=1). */
export function placeFromNominatim(item) {
  const lat = Number(item?.lat)
  const lon = Number(item?.lon)
  const name = item?.name || String(item?.display_name || '').split(',')[0].trim()
  if (!name || !Number.isFinite(lat) || !Number.isFinite(lon)) return null
  const address = item.address || {}
  // For a landmark or a postal code, say which town it is in.
  const town = address.city || address.town || address.village || address.municipality || ''
  const state = town && town !== name ? town : address.state || address.region || ''
  return { name: String(name), state: String(state), country: String(address.country_code || '').toUpperCase(), lat: coord(lat), lon: coord(lon) }
}

/** The same place listed twice (same name within about a kilometre) is kept once. */
export function uniquePlaces(places) {
  const seen = new Set()
  return places.filter((place) => {
    if (!place) return false
    const key = `${place.name.toLowerCase()}|${place.lat.toFixed(2)}|${place.lon.toFixed(2)}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}
