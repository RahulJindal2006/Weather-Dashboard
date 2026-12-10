// OpenWeather replies cut down to what the server reads, for tests. The numbers are arbitrary.

export const OFFSET = -18000 // Toronto in winter: five hours behind UTC

/** A moment on the UTC clock as Unix seconds: at(20, 15) is 15:00 UTC on 20 November 2026. */
export const at = (day, hour = 0, minute = 0) => Date.UTC(2026, 10, day, hour, minute) / 1000

export function current(overrides = {}) {
  return {
    coord: { lon: -79.383, lat: 43.653 },
    weather: [{ id: 803, main: 'Clouds', description: 'broken clouds', icon: '04d' }],
    main: { temp: 5.26, feels_like: 1.94, temp_min: 4.1, temp_max: 6.3, pressure: 1012, sea_level: 1012, grnd_level: 998, humidity: 71 },
    visibility: 10000,
    wind: { speed: 5.66, deg: 250, gust: 9.1 },
    clouds: { all: 75 },
    dt: at(20, 15, 30), // 10:30 in Toronto
    sys: { country: 'CA', sunrise: at(20, 12, 16), sunset: at(20, 21, 47) },
    timezone: OFFSET,
    name: 'Toronto',
    cod: 200,
    ...overrides,
  }
}

/** One three-hour step of the forecast. */
export function step(dt, temp, extra = {}) {
  const { weather, pop = 0, rain, snow, pod = 'd', wind = 4, humidity = 60 } = extra
  const out = {
    dt,
    main: { temp, feels_like: temp - 2, pressure: 1012, humidity },
    weather: [weather ?? { id: 802, main: 'Clouds', description: 'scattered clouds', icon: pod === 'd' ? '03d' : '03n' }],
    clouds: { all: 40 },
    wind: { speed: wind, deg: 200, gust: wind * 1.5 },
    pop,
    sys: { pod },
  }
  if (rain !== undefined) out.rain = { '3h': rain }
  if (snow !== undefined) out.snow = { '3h': snow }
  return out
}

const RAIN = { id: 500, main: 'Rain', description: 'light rain', icon: '10d' }
const HEAVY = { id: 502, main: 'Rain', description: 'heavy intensity rain', icon: '10d' }

/**
 * Forty steps from 18:00 UTC on the 20th (13:00 in Toronto), three hours apart.
 * Temperatures rise by a degree a day and swing by the hour; the 22nd has rain in three of its steps.
 */
export function forecast() {
  const list = []
  for (let i = 0; i < 40; i += 1) {
    const dt = at(20, 18) + i * 10800
    const local = new Date((dt + OFFSET) * 1000)
    const hour = local.getUTCHours()
    const day = local.getUTCDate()
    const temp = (day - 20) + 4 * Math.cos(((hour - 15) / 24) * 2 * Math.PI)
    const pod = hour >= 8 && hour < 17 ? 'd' : 'n'
    const wet = day === 22 && hour >= 7 && hour < 16
    list.push(step(dt, Math.round(temp * 100) / 100, wet ? { weather: hour === 10 ? HEAVY : RAIN, pop: hour === 10 ? 0.9 : 0.6, rain: hour === 10 ? 5 : 1.25, pod } : { pop: 0.1, pod }))
  }
  return { cod: '200', cnt: 40, list, city: { name: 'Toronto', country: 'CA', coord: { lat: 43.653, lon: -79.383 }, timezone: OFFSET, sunrise: at(20, 12, 16), sunset: at(20, 21, 47) } }
}

export function air(aqi = 2, components = { co: 230.3, no: 0.1, no2: 12.4, o3: 61.2, so2: 2.1, pm2_5: 11.6, pm10: 18.9, nh3: 0.7 }) {
  return { coord: { lon: -79.383, lat: 43.653 }, list: [{ main: { aqi }, components, dt: at(20, 15) }] }
}
