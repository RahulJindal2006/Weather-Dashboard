import assert from 'node:assert/strict'
import { test } from 'node:test'
import { groupDays, localDate, normalizeAir, normalizeGlance, normalizeNow, normalizeWeather, placeFromNominatim, placeFromOpenWeather, uniquePlaces } from '../server/lib/normalize.js'
import { OFFSET, air, at, current, forecast, step } from './support/fixtures.js'

test('the calendar date is the place’s own, not UTC’s', () => {
  assert.equal(localDate(at(21, 2), OFFSET), '2026-11-20') // 02:00 UTC on the 21st is still the evening of the 20th in Toronto
  assert.equal(localDate(at(20, 23), 9 * 3600), '2026-11-21') // and already the next morning in Tokyo
})

test('current conditions keep what OpenWeather sent, to a tenth of a degree', () => {
  const now = normalizeNow(current())
  assert.equal(now.temp, 5.3)
  assert.equal(now.feelsLike, 1.9)
  assert.deepEqual(now.condition, { id: 803, kind: 'clouds', sky: 'cloudy', text: 'Broken clouds', isDay: true })
  assert.deepEqual(now.wind, { speed: 5.7, deg: 250, gust: 9.1 })
  assert.equal(now.humidity, 71)
  assert.equal(now.pressure, 1012)
  assert.equal(now.visibility, 10000)
  assert.equal(now.rain, 0)
})

test('night is read from the icon, or from sunrise and sunset when there is no icon', () => {
  assert.equal(normalizeNow(current({ weather: [{ id: 800, description: 'clear sky', icon: '01n' }] })).condition.isDay, false)
  assert.equal(normalizeNow(current({ weather: [{ id: 800, description: 'clear sky' }], dt: at(20, 23) })).condition.isDay, false) // after the 21:47 sunset
  assert.equal(normalizeNow(current({ weather: [{ id: 800, description: 'clear sky' }], dt: at(20, 15) })).condition.isDay, true)
})

test('a reading that was not sent is null, never a guess', () => {
  const now = normalizeNow(current({ visibility: undefined, wind: { speed: 2 }, clouds: undefined }))
  assert.equal(now.visibility, null)
  assert.equal(now.clouds, null)
  assert.deepEqual(now.wind, { speed: 2, deg: null, gust: null })
})

test('a reply with no temperature is refused as unreadable', () => {
  assert.throws(() => normalizeNow({ dt: at(20, 15), main: {} }), { code: 'weather_unavailable', status: 502 })
  assert.throws(() => normalizeWeather({ current: current(), forecast: { cod: '200' }, air: null }), { code: 'weather_unavailable' })
})

test('the forecast is grouped into the place’s own days', () => {
  const data = normalizeWeather({ current: current(), forecast: forecast(), air: air() })
  assert.equal(data.hours.length, 40)
  assert.deepEqual(data.days.map((day) => day.date), ['2026-11-20', '2026-11-21', '2026-11-22', '2026-11-23', '2026-11-24'])
  assert.deepEqual(data.days.map((day) => day.steps), [4, 8, 8, 8, 8])
  assert.deepEqual(data.days.map((day) => day.isToday), [true, false, false, false, false])
})

test('the forecast’s last, partial day is left out', () => {
  const data = normalizeWeather({ current: current(), forecast: forecast(), air: null })
  assert.ok(!data.days.some((day) => day.date === '2026-11-25')) // only four of its eight steps are in the forecast
})

test('today’s high and low count the current reading; later days use their own steps', () => {
  const [today, tomorrow] = normalizeWeather({ current: current(), forecast: forecast(), air: null }).days
  assert.equal(today.max, 5.3) // the reading now, warmer than anything left in the forecast for today
  assert.equal(today.min, -1)
  assert.equal(tomorrow.max, 4.9)
  assert.equal(tomorrow.min, -2.9)
})

test('a day’s rain is the sum of its steps and its chance of rain is the highest of them', () => {
  const wet = normalizeWeather({ current: current(), forecast: forecast(), air: null }).days[2]
  assert.equal(wet.date, '2026-11-22')
  assert.equal(wet.rain, 7.5)
  assert.equal(wet.snow, 0)
  assert.equal(wet.pop, 0.9)
})

test('a day is summed up by its rain when a quarter of it is wet, heaviest first', () => {
  const days = normalizeWeather({ current: current(), forecast: forecast(), air: null }).days
  assert.equal(days[2].condition.kind, 'heavy-rain')
  assert.equal(days[2].condition.text, 'Heavy intensity rain')
  assert.equal(days[1].condition.kind, 'scattered') // a dry day is whatever was most common
})

test('one damp step in eight does not make a rainy day', () => {
  const now = normalizeNow(current())
  const hours = normalizeWeather({ current: current(), forecast: forecast(), air: null }).hours.map((hour) => ({ ...hour }))
  // make the 23rd dry but for a single drizzly step at night
  const day = hours.filter((hour) => localDate(hour.time, OFFSET) === '2026-11-23')
  day[0].condition = { id: 300, kind: 'drizzle', sky: 'rain', text: 'Light intensity drizzle', isDay: false }
  assert.equal(groupDays(now, hours, OFFSET).find((d) => d.date === '2026-11-23').condition.kind, 'scattered')
})

test('late in the evening today is still listed, from the current reading alone', () => {
  const late = current({ dt: at(21, 4, 30) }) // 23:30 on the 20th in Toronto
  const list = []
  for (let i = 0; i < 40; i += 1) list.push(step(at(21, 6) + i * 10800, 2)) // the forecast starts at 01:00 on the 21st
  const days = normalizeWeather({ current: late, forecast: { list, city: { timezone: OFFSET } }, air: null }).days
  assert.equal(days[0].date, '2026-11-20')
  assert.equal(days[0].isToday, true)
  assert.equal(days[0].steps, 0)
  assert.equal(days[0].min, 5.3)
  assert.equal(days[0].max, 5.3)
  assert.equal(days[0].pop, null) // nothing is known about rain for a day with no steps left
  assert.equal(days.length, 6) // today and the five full days after it
})

test('air quality carries OpenWeather’s index, its name and each pollutant’s own level', () => {
  const quality = normalizeAir(air())
  assert.equal(quality.aqi, 2)
  assert.equal(quality.name, 'Fair')
  assert.deepEqual(quality.levels, { pm2_5: 2, pm10: 1, o3: 2, no2: 1, so2: 1, co: 1 })
  assert.equal(quality.components.pm2_5, 11.6)
  assert.ok(!('nh3' in quality.components)) // ammonia is not part of the index, so it is not shown
})

test('no air quality reading is null, not level 1', () => {
  assert.equal(normalizeAir(null), null)
  assert.equal(normalizeAir({ list: [] }), null)
  assert.equal(normalizeAir({ list: [{ main: { aqi: 9 }, components: {} }] }), null)
})

test('a glance is the temperature, the sky and the clock offset', () => {
  assert.deepEqual(normalizeGlance(current()), { temp: 5.3, condition: { id: 803, kind: 'clouds', sky: 'cloudy', text: 'Broken clouds', isDay: true }, time: at(20, 15, 30), utcOffset: OFFSET })
})

test('places from both searches come out in one shape', () => {
  assert.deepEqual(placeFromOpenWeather({ name: 'Toronto', lat: 43.6534817, lon: -79.3839347, country: 'CA', state: 'Ontario', local_names: { fr: 'Toronto' } }), { name: 'Toronto', state: 'Ontario', country: 'CA', lat: 43.6535, lon: -79.3839 })
  assert.deepEqual(
    placeFromNominatim({ lat: '43.6426', lon: '-79.3871', name: 'CN Tower', display_name: 'CN Tower, 290, Bremner Boulevard, Toronto, Ontario, Canada', address: { city: 'Toronto', state: 'Ontario', country_code: 'ca' } }),
    { name: 'CN Tower', state: 'Toronto', country: 'CA', lat: 43.6426, lon: -79.3871 },
  )
  assert.equal(placeFromOpenWeather({ name: 'Nowhere' }), null)
  assert.equal(placeFromNominatim({ lat: 'x', lon: 'y' }), null)
})

test('the same place listed twice is kept once', () => {
  const a = { name: 'Paris', state: '', country: 'FR', lat: 48.8566, lon: 2.3522 }
  const texas = { name: 'Paris', state: 'Texas', country: 'US', lat: 33.6609, lon: -95.5555 }
  assert.deepEqual(uniquePlaces([a, { ...a, lat: 48.8589 }, null, texas]), [a, texas])
})
