import assert from 'node:assert/strict'
import { test } from 'node:test'
import { AQI_NAMES, levelOf } from '../shared/aqi.js'
import { isWet, kindOf, sentence, skyOf, weightOf } from '../shared/conditions.js'
import { DAY_MS, lightOf, startOfLocalDay, stretchesAbove, sunDay, sunElevation, sunPath } from '../shared/sun.js'

const utc = (...parts) => Date.UTC(...parts)
const hours = (ms) => ms / 3600000

test('air quality levels follow OpenWeather’s table at each boundary', () => {
  assert.deepEqual(AQI_NAMES, { 1: 'Good', 2: 'Fair', 3: 'Moderate', 4: 'Poor', 5: 'Very poor' })
  assert.deepEqual([0, 9.99, 10, 24.9, 25, 49.9, 50, 74.9, 75, 300].map((v) => levelOf('pm2_5', v)), [1, 1, 2, 2, 3, 3, 4, 4, 5, 5])
  assert.deepEqual([19.9, 20, 50, 100, 200].map((v) => levelOf('pm10', v)), [1, 2, 3, 4, 5])
  assert.deepEqual([59, 60, 100, 140, 180].map((v) => levelOf('o3', v)), [1, 2, 3, 4, 5])
  assert.deepEqual([39, 40, 70, 150, 200].map((v) => levelOf('no2', v)), [1, 2, 3, 4, 5])
  assert.deepEqual([19, 20, 80, 250, 350].map((v) => levelOf('so2', v)), [1, 2, 3, 4, 5])
  assert.deepEqual([4399, 4400, 9400, 12400, 15400].map((v) => levelOf('co', v)), [1, 2, 3, 4, 5])
})

test('a pollutant with no table, or no reading, has no level', () => {
  assert.equal(levelOf('nh3', 3), null)
  assert.equal(levelOf('pm2_5', undefined), null)
  assert.equal(levelOf('pm2_5', -1), null)
  assert.equal(levelOf('pm2_5', NaN), null)
})

test('condition codes map to what the page draws', () => {
  const cases = { 200: 'thunder', 232: 'thunder', 301: 'drizzle', 500: 'rain', 501: 'rain', 502: 'heavy-rain', 504: 'heavy-rain', 511: 'sleet', 520: 'rain', 522: 'heavy-rain', 600: 'snow', 602: 'snow', 611: 'sleet', 616: 'sleet', 622: 'snow', 701: 'fog', 711: 'haze', 741: 'fog', 761: 'haze', 771: 'wind', 781: 'wind', 800: 'clear', 801: 'few', 802: 'scattered', 803: 'clouds', 804: 'overcast' }
  for (const [code, kind] of Object.entries(cases)) assert.equal(kindOf(Number(code)), kind, `code ${code}`)
  assert.equal(kindOf(999), 'clouds') // a code nobody has heard of is drawn as cloud
})

test('each kind belongs to a sky and the wet ones outrank the dry', () => {
  assert.equal(skyOf('few'), 'clear')
  assert.equal(skyOf('heavy-rain'), 'rain')
  assert.equal(skyOf('sleet'), 'snow')
  assert.equal(skyOf('thunder'), 'storm')
  assert.ok(weightOf('thunder') > weightOf('heavy-rain') && weightOf('heavy-rain') > weightOf('rain') && weightOf('rain') > weightOf('overcast') && weightOf('overcast') > weightOf('clear'))
  assert.deepEqual(['thunder', 'snow', 'drizzle', 'fog', 'overcast', 'clear'].map(isWet), [true, true, true, false, false, false])
  assert.equal(sentence('broken clouds'), 'Broken clouds')
  assert.equal(sentence(undefined), '')
})

test('at the equator on the March equinox the sun passes almost overhead at noon', () => {
  const noon = utc(2026, 2, 20, 12, 7) // solar noon at longitude 0 is a few minutes after 12:00 UTC in March
  assert.ok(sunElevation(noon, 0, 0) > 89, `was ${sunElevation(noon, 0, 0)}`)
  assert.ok(sunElevation(utc(2026, 2, 21, 0, 7), 0, 0) < -89) // and almost underfoot at midnight
})

test('the sun’s noon height follows the season', () => {
  // At latitude 45 the midday sun stands about 68.4° up in June and 21.6° in December (90 - 45 ± 23.44).
  const june = sunDay(utc(2026, 5, 21), 45, 0).noon.elevation
  const december = sunDay(utc(2026, 11, 21), 45, 0).noon.elevation
  assert.ok(Math.abs(june - 68.44) < 0.3, `June ${june}`)
  assert.ok(Math.abs(december - 21.56) < 0.3, `December ${december}`)
})

test('days are long in summer, short in winter and about twelve hours at the equinox', () => {
  const june = hours(sunDay(utc(2026, 5, 21), 45, 0).daylight)
  const december = hours(sunDay(utc(2026, 11, 21), 45, 0).daylight)
  const equinox = hours(sunDay(utc(2026, 2, 20), 45, 0).daylight)
  assert.ok(june > 15.5 && june < 15.8, `June ${june}`)
  assert.ok(december > 8.6 && december < 8.9, `December ${december}`)
  assert.ok(equinox > 12 && equinox < 12.3, `equinox ${equinox}`)
})

test('sunrise comes before noon and sunset after it, on the place’s own day', () => {
  const offset = -5 * 3600
  const start = startOfLocalDay(utc(2026, 10, 20, 15, 30), offset)
  assert.equal(new Date(start).toISOString(), '2026-11-20T05:00:00.000Z') // midnight in Toronto
  const day = sunDay(start, 43.6532, -79.3832)
  assert.ok(day.sunrise > start && day.sunrise < day.noon.t && day.noon.t < day.sunset && day.sunset < start + DAY_MS)
  assert.equal(day.polar, null)
  // Published times for Toronto on 20 November 2026 are 07:18 and 16:48 (sunrise-sunset.net, read 20 Nov 2026).
  assert.ok(Math.abs(hours(day.sunrise - start) - (7 + 18 / 60)) < 2 / 60, `sunrise ${hours(day.sunrise - start)}`)
  assert.ok(Math.abs(hours(day.sunset - start) - (16 + 48 / 60)) < 2 / 60, `sunset ${hours(day.sunset - start)}`)
})

test('beyond the polar circle the sun stays down in midwinter and up in midsummer', () => {
  const winter = sunDay(utc(2026, 11, 21, -1), 69.6492, 18.9553) // Tromsø
  assert.equal(winter.polar, 'night')
  assert.equal(winter.sunrise, null)
  assert.equal(winter.sunset, null)
  assert.equal(winter.daylight, 0)
  const summer = sunDay(utc(2026, 5, 21, -2), 69.6492, 18.9553)
  assert.equal(summer.polar, 'day')
  assert.equal(summer.daylight, DAY_MS)
})

test('the path covers the whole day and the light is named by the sun’s height', () => {
  const path = sunPath(utc(2026, 10, 20, 5), 43.6532, -79.3832)
  assert.equal(path.length, 145)
  assert.equal(path.at(-1).t - path[0].t, DAY_MS)
  assert.deepEqual([40, 6.1, 6, 0, -0.8, -0.9, -5.9, -6, -30].map(lightOf), ['day', 'day', 'low', 'low', 'low', 'twilight', 'twilight', 'night', 'night'])
})

test('a path is cut cleanly where it crosses a level, into as many stretches as there are', () => {
  const path = [-10, -2, 6, 14, 6, -2, -10].map((elevation, i) => ({ t: i * 100, elevation }))
  const up = stretchesAbove(path, 0)
  assert.equal(up.length, 1)
  assert.deepEqual(up[0][0], { t: 125, elevation: 0 }) // a quarter of the way from -2 to 6
  assert.deepEqual(up[0].at(-1), { t: 475, elevation: 0 })
  assert.deepEqual(up[0].slice(1, -1).map((point) => point.elevation), [6, 14, 6])

  // Daylight that straddles midnight comes back as two stretches, one at each end of the day.
  const split = [5, -5, -20, -5, 5].map((elevation, i) => ({ t: i * 100, elevation }))
  const two = stretchesAbove(split, 0)
  assert.equal(two.length, 2)
  assert.deepEqual(two[0], [{ t: 0, elevation: 5 }, { t: 50, elevation: 0 }])
  assert.deepEqual(two[1], [{ t: 350, elevation: 0 }, { t: 400, elevation: 5 }])

  assert.deepEqual(stretchesAbove(path, 20), []) // never that high
  assert.equal(stretchesAbove(path, -18).length, 1) // never that low: the whole path, uncut
  assert.equal(stretchesAbove(path, -18)[0].length, path.length)
})

test('Tromsø in late November: a few hours of sun, then none', () => {
  // 20 November 2026 in Tromsø (UTC+1). The almanac has the polar night starting a week later.
  const short = sunDay(startOfLocalDay(utc(2026, 10, 20, 12), 3600), 69.6492, 18.9553)
  assert.equal(short.polar, null)
  assert.ok(short.daylight > 2.5 * 3600000 && short.daylight < 3.6 * 3600000, `daylight was ${hours(short.daylight)} h`)
  assert.ok(short.noon.elevation > 0 && short.noon.elevation < 1.5)
  const gone = sunDay(startOfLocalDay(utc(2026, 11, 5, 12), 3600), 69.6492, 18.9553)
  assert.equal(gone.polar, 'night')
})
