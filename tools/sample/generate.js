// Made-up weather in the exact shapes OpenWeather replies with, for running the dashboard without a key
// (`npm run sample`). It is not real weather and the page says so wherever it shows it.
//
// The same place at the same moment always gets the same weather, so the current reading and the
// forecast agree with each other, and a page reloaded a minute later has not changed its mind.
// Sunrise and sunset are not made up: they are worked out from the place and the date (shared/sun.js).
import { DAY_MS, HORIZON, startOfLocalDay, sunDay, sunElevation } from '../../shared/sun.js'
import { LANDMARKS, PLACES } from './places.js'

const HOUR = 3600
const DAY = 86400

const SKY = {
  clear: { id: 800, main: 'Clear', description: 'clear sky', icon: '01', clouds: 2 },
  few: { id: 801, main: 'Clouds', description: 'few clouds', icon: '02', clouds: 18 },
  scattered: { id: 802, main: 'Clouds', description: 'scattered clouds', icon: '03', clouds: 40 },
  broken: { id: 803, main: 'Clouds', description: 'broken clouds', icon: '04', clouds: 70 },
  overcast: { id: 804, main: 'Clouds', description: 'overcast clouds', icon: '04', clouds: 97 },
  drizzle: { id: 300, main: 'Drizzle', description: 'light intensity drizzle', icon: '09', clouds: 90 },
  lightRain: { id: 500, main: 'Rain', description: 'light rain', icon: '10', clouds: 88 },
  rain: { id: 501, main: 'Rain', description: 'moderate rain', icon: '10', clouds: 95 },
  heavyRain: { id: 502, main: 'Rain', description: 'heavy intensity rain', icon: '10', clouds: 100 },
  thunder: { id: 211, main: 'Thunderstorm', description: 'thunderstorm', icon: '11', clouds: 92 },
  thunderRain: { id: 201, main: 'Thunderstorm', description: 'thunderstorm with rain', icon: '11', clouds: 100 },
  sleet: { id: 615, main: 'Snow', description: 'light rain and snow', icon: '13', clouds: 95 },
  lightSnow: { id: 600, main: 'Snow', description: 'light snow', icon: '13', clouds: 92 },
  snow: { id: 601, main: 'Snow', description: 'snow', icon: '13', clouds: 100 },
  mist: { id: 701, main: 'Mist', description: 'mist', icon: '50', clouds: 60 },
  fog: { id: 741, main: 'Fog', description: 'fog', icon: '50', clouds: 75 },
}

// ── Repeatable randomness ───────────────────────────────────────────────────
function hash(text) {
  let h = 2166136261
  for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  return h >>> 0
}

function seeded(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const clamp = (value, low, high) => Math.max(low, Math.min(high, value))
const round = (value, places = 2) => Math.round(value * 10 ** places) / 10 ** places
const plain = (text) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()

// ── Places ──────────────────────────────────────────────────────────────────
function distanceKm(aLat, aLon, bLat, bLon) {
  const rad = Math.PI / 180
  const dLat = (bLat - aLat) * rad
  const dLon = (bLon - aLon) * rad
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * rad) * Math.cos(bLat * rad) * Math.sin(dLon / 2) ** 2
  return 6371 * 2 * Math.asin(Math.sqrt(a))
}

function nearest(lat, lon) {
  let best = null
  for (const place of PLACES) {
    const km = distanceKm(lat, lon, place.lat, place.lon)
    if (!best || km < best.km) best = { place, km }
  }
  return best
}

// The climate at a point: a listed place's if one is close, otherwise a guess from the latitude.
function climateAt(lat, lon) {
  const { place, km } = nearest(lat, lon)
  // `key` is what the made-up weather is drawn from: one per listed place, so that two requests a few
  // streets apart agree, and one per half degree elsewhere.
  if (km < 60) return { ...place, lat, lon, named: true, key: place.name }
  const far = Math.abs(lat)
  const key = `${Math.round(lat * 2) / 2},${Math.round(lon * 2) / 2}`
  return { name: '', state: '', country: '', lat, lon, offset: Math.round(lon / 15), mean: 27 - 0.4 * far, season: Math.min(16, 0.3 * far), daily: 4.5, wet: 0.3, air: 2, named: false, key }
}

// ── The weather ─────────────────────────────────────────────────────────────
// What one local day is like at a place: the same every time it is asked.
function dayPlan(climate, dayNumber) {
  const rand = seeded(hash(climate.key) ^ Math.imul(dayNumber, 2654435761))
  return {
    wet: rand() < climate.wet,
    cloud: rand(),
    shift: (rand() - 0.5) * 6, // how far the day sits from the seasonal normal, °C
    wind: 1.5 + rand() * 6,
    windFrom: Math.floor(rand() * 360),
    wetStart: Math.floor(rand() * 5), // the three-hour step the rain starts in
    wetSteps: 2 + Math.floor(rand() * 4),
    heavy: rand() < 0.3,
    storm: rand() < 0.3,
    fog: rand() < 0.08,
  }
}

function feelsLike(temp, speed, humidity) {
  const kmh = speed * 3.6
  if (temp <= 10 && kmh > 4.8) return 13.12 + 0.6215 * temp - 11.37 * kmh ** 0.16 + 0.3965 * temp * kmh ** 0.16 // wind chill
  if (temp >= 27) return temp + 0.05 * (humidity - 40) // muggy air feels warmer
  return temp - 0.3
}

// The sky at one moment (Unix seconds).
function skyAt(climate, unix) {
  const local = unix + climate.offset * HOUR
  const dayNumber = Math.floor(local / DAY)
  const hour = (local - dayNumber * DAY) / HOUR
  const plan = dayPlan(climate, dayNumber)
  const next = dayPlan(climate, dayNumber + 1)
  const blend = hour / 24 // ease towards tomorrow so nothing jumps at midnight
  const ripple = seeded(hash(climate.key) ^ Math.floor(unix / (3 * HOUR)))

  const step = Math.floor(hour / 3)
  const raining = plan.wet && step >= plan.wetStart && step < plan.wetStart + plan.wetSteps
  const cloudiness = plan.wet ? 0.8 + plan.cloud * 0.2 : plan.cloud * (1 - blend) + (next.wet ? 0.8 : next.cloud) * blend

  const dayOfYear = Math.floor((local % (365.25 * DAY)) / DAY)
  const seasonal = climate.season * Math.cos((2 * Math.PI * (dayOfYear - 200)) / 365) * (climate.lat >= 0 ? 1 : -1)
  const daily = climate.daily * (1 - 0.5 * cloudiness) * Math.cos((2 * Math.PI * (hour - 15)) / 24) // warmest mid-afternoon; cloud flattens the day
  let temp = climate.mean + seasonal + plan.shift * (1 - blend) + next.shift * blend + daily + (ripple() - 0.5) * 0.8
  if (raining) temp -= 1.2

  let sky
  if (raining) {
    if (temp <= 0.5) sky = plan.heavy ? SKY.snow : SKY.lightSnow
    else if (temp < 2.5) sky = SKY.sleet
    else if (plan.storm && temp > 21) sky = plan.heavy ? SKY.thunderRain : SKY.thunder
    else if (plan.heavy) sky = step === plan.wetStart ? SKY.rain : SKY.heavyRain
    else sky = ripple() < 0.3 ? SKY.drizzle : step === plan.wetStart ? SKY.lightRain : SKY.rain
  } else if (plan.fog && !plan.wet && hour < 9) sky = hour < 6 ? SKY.fog : SKY.mist
  else if (cloudiness < 0.14) sky = SKY.clear
  else if (cloudiness < 0.32) sky = SKY.few
  else if (cloudiness < 0.52) sky = SKY.scattered
  else if (cloudiness < 0.8) sky = SKY.broken
  else sky = SKY.overcast

  const nearRain = plan.wet && (step === plan.wetStart - 1 || step === plan.wetStart + plan.wetSteps)
  const pop = raining ? clamp(0.62 + ripple() * 0.38, 0, 1) : nearRain ? 0.3 + ripple() * 0.15 : clamp(cloudiness * 0.14, 0, 0.2)
  const volume = raining ? (plan.heavy ? 4 + ripple() * 9 : 0.4 + ripple() * 2.4) : 0
  const frozen = sky.main === 'Snow'

  const speed = clamp(plan.wind * (1 - blend) + next.wind * blend + Math.sin((hour / 24) * 2 * Math.PI) * 0.8 + (raining ? 1.6 : 0), 0.3, 22)
  const humidity = Math.round(clamp(58 + cloudiness * 22 + (raining ? 14 : 0) - daily * 2.4 + (sky === SKY.fog ? 20 : 0), 18, 100))
  const pressure = Math.round(1016 + (plan.wet ? -9 : 5) * (1 - blend) + (next.wet ? -9 : 5) * blend - plan.shift * 0.6)
  const up = sunElevation(unix * 1000, climate.lat, climate.lon) >= HORIZON

  return {
    temp: round(temp),
    feels: round(feelsLike(temp, speed, humidity)),
    humidity,
    pressure,
    visibility: sky === SKY.fog ? 400 : sky === SKY.mist ? 2500 : sky === SKY.heavyRain || sky === SKY.snow ? 4500 : 10000,
    wind: { speed: round(speed), deg: Math.round((plan.windFrom + hour * 5) % 360), gust: round(speed * (1.35 + ripple() * 0.5)) },
    clouds: Math.round(clamp(sky.clouds + (ripple() - 0.5) * 8, 0, 100)),
    weather: [{ id: sky.id, main: sky.main, description: sky.description, icon: sky.icon + (up ? 'd' : 'n') }],
    pop: round(pop),
    rain: frozen ? 0 : round(volume),
    snow: frozen ? round(volume) : 0,
    up,
  }
}

function sunTimes(climate, unix) {
  const start = startOfLocalDay(unix * 1000, climate.offset * HOUR)
  const today = sunDay(start, climate.lat, climate.lon)
  // On a day the sun never crosses the horizon OpenWeather still sends two times; noon stands in for both.
  const noon = Math.round((start + DAY_MS / 2) / 1000)
  return { sunrise: today.sunrise ? Math.round(today.sunrise / 1000) : noon, sunset: today.sunset ? Math.round(today.sunset / 1000) : noon }
}

const main = (sky) => ({ temp: sky.temp, feels_like: sky.feels, temp_min: sky.temp, temp_max: sky.temp, pressure: sky.pressure, sea_level: sky.pressure, grnd_level: sky.pressure - 12, humidity: sky.humidity })
const nameOf = (climate) => (climate.named ? climate.name : '')

/** The reply of GET /data/2.5/weather. `nowSeconds` is the moment it is asked. */
export function currentWeather(lat, lon, nowSeconds) {
  const climate = climateAt(lat, lon)
  const sky = skyAt(climate, nowSeconds)
  const reply = {
    coord: { lon, lat },
    weather: sky.weather,
    base: 'stations',
    main: main(sky),
    visibility: sky.visibility,
    wind: sky.wind,
    clouds: { all: sky.clouds },
    dt: nowSeconds,
    sys: { country: climate.country, ...sunTimes(climate, nowSeconds) },
    timezone: climate.offset * HOUR,
    id: hash(`${lat},${lon}`) % 9000000,
    name: nameOf(climate),
    cod: 200,
  }
  if (sky.rain > 0) reply.rain = { '1h': round(sky.rain / 3) }
  if (sky.snow > 0) reply.snow = { '1h': round(sky.snow / 3) }
  return reply
}

/** The reply of GET /data/2.5/forecast: forty steps, three hours apart, on the UTC clock as OpenWeather's are. */
export function forecast(lat, lon, nowSeconds) {
  const climate = climateAt(lat, lon)
  const first = (Math.floor(nowSeconds / (3 * HOUR)) + 1) * 3 * HOUR
  const list = []
  for (let i = 0; i < 40; i += 1) {
    const dt = first + i * 3 * HOUR
    const sky = skyAt(climate, dt)
    const step = {
      dt,
      main: { ...main(sky), temp_kf: 0 },
      weather: sky.weather,
      clouds: { all: sky.clouds },
      wind: sky.wind,
      visibility: sky.visibility,
      pop: sky.pop,
      sys: { pod: sky.up ? 'd' : 'n' },
      dt_txt: new Date(dt * 1000).toISOString().slice(0, 19).replace('T', ' '),
    }
    if (sky.rain > 0) step.rain = { '3h': sky.rain }
    if (sky.snow > 0) step.snow = { '3h': sky.snow }
    list.push(step)
  }
  return {
    cod: '200',
    message: 0,
    cnt: list.length,
    list,
    city: { id: hash(`${lat},${lon}`) % 9000000, name: nameOf(climate), coord: { lat, lon }, country: climate.country, population: 0, timezone: climate.offset * HOUR, ...sunTimes(climate, nowSeconds) },
  }
}

// Where each air quality level's band of fine particles (PM2.5, µg/m³) starts, from OpenWeather's own table.
const PM25 = [0, 10, 25, 50, 75, 140]

/** The reply of GET /data/2.5/air_pollution. */
export function airPollution(lat, lon, nowSeconds) {
  const climate = climateAt(lat, lon)
  const dayNumber = Math.floor((nowSeconds + climate.offset * HOUR) / DAY)
  const plan = dayPlan(climate, dayNumber)
  const rand = seeded(hash(`air ${climate.key}`) ^ dayNumber)
  const aqi = clamp(climate.air + (plan.wet ? -1 : 0) + (rand() < 0.2 ? 1 : 0), 1, 5)
  const pm25 = PM25[aqi - 1] + rand() * (PM25[aqi] - PM25[aqi - 1]) * 0.9
  return {
    coord: { lon, lat },
    list: [
      {
        main: { aqi },
        components: {
          co: round(210 + rand() * 260 + aqi * 120),
          no: round(0.2 + rand() * 3 * aqi),
          no2: round(4 + rand() * 9 * aqi),
          o3: round(28 + rand() * 50),
          so2: round(0.6 + rand() * 3.5 * aqi),
          pm2_5: round(pm25),
          pm10: round(pm25 * (1.25 + rand() * 0.3)),
          nh3: round(0.4 + rand() * 2.5 * aqi),
        },
        dt: nowSeconds,
      },
    ],
  }
}

/** The reply of GET /geo/1.0/direct: listed places whose name starts with what was typed. */
export function geocode(q, limit = 5) {
  const [name, ...rest] = String(q).split(',').map(plain)
  if (!name) return []
  const country = rest.at(-1)
  return PLACES.filter((place) => plain(place.name).startsWith(name) && (!country || rest.length === 0 || plain(place.country) === country || plain(place.state) === country))
    .slice(0, limit)
    .map(({ name: n, state, country: c, lat, lon }) => ({ name: n, lat, lon, country: c, ...(state ? { state } : {}) }))
}

/** The reply of GET /geo/1.0/reverse: the listed place within 150 km, if there is one. */
export function reverseGeocode(lat, lon) {
  const { place, km } = nearest(lat, lon)
  if (km > 150) return []
  return [{ name: place.name, lat: place.lat, lon: place.lon, country: place.country, ...(place.state ? { state: place.state } : {}) }]
}

/** The reply of Nominatim's /search (format=jsonv2, addressdetails=1): landmarks and a postal code. */
export function landmarkSearch(q, limit = 5) {
  const wanted = plain(q)
  if (!wanted) return []
  return LANDMARKS.filter((mark) => plain(mark.name).includes(wanted) || wanted.includes(plain(mark.name)))
    .slice(0, limit)
    .map((mark) => ({
      lat: String(mark.lat),
      lon: String(mark.lon),
      name: mark.name,
      display_name: `${mark.name}, ${mark.town}, ${mark.state}`,
      address: { city: mark.town, state: mark.state, country_code: mark.country.toLowerCase() },
    }))
}
