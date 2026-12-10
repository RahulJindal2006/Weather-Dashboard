import assert from 'node:assert/strict'
import { test } from 'node:test'
import { tempColor } from '../src/lib/color.js'
import { chance, clock, compass, countryName, degrees, depth, dewPoint, duration, pressure, shortDate, speed, temp, visibility } from '../src/lib/format.js'
import { READY, announceReady } from '../src/lib/frame.js'
import { cleanPlace, coordinateName, placeFromSearch, samePlace, searchFromPlace, timeName } from '../src/lib/place.js'
import { bounds, linear, smoothPath, ticks } from '../src/lib/scale.js'
import { readSky } from '../src/lib/sky.js'

// The arithmetic the page does on what the server sends: units, wording, colours and chart geometry.

test('temperatures are whole degrees with a real minus sign, in either unit', () => {
  assert.equal(temp(-12.4, 'metric'), '−12°')
  assert.equal(temp(-12.4, 'imperial'), '10°') // 9.68 °F
  assert.equal(temp(23.5, 'metric'), '24°')
  assert.equal(temp(-0.4, 'metric'), '0°') // never "−0°"
  assert.equal(temp(-17.9, 'imperial'), '0°') // -0.22 °F
  assert.equal(temp(null, 'metric'), '–')
  assert.equal(degrees(100, 'imperial'), 212)
  assert.equal(degrees(undefined, 'metric'), null)
})

test('wind is km/h or mph from metres a second', () => {
  assert.deepEqual(speed(10, 'metric'), { value: 36, unit: 'km/h' })
  assert.deepEqual(speed(10, 'imperial'), { value: 22, unit: 'mph' })
  assert.deepEqual(speed(null, 'metric'), { value: null, unit: 'km/h' })
})

test('visibility says "or more" at the most OpenWeather reports', () => {
  assert.equal(visibility(10000, 'metric'), '10 km or more')
  assert.equal(visibility(10000, 'imperial'), '6 mi or more')
  assert.equal(visibility(4500, 'metric'), '4.5 km')
  assert.equal(visibility(400, 'metric'), '400 m')
  assert.equal(visibility(4500, 'imperial'), '2.8 mi')
  assert.equal(visibility(null, 'metric'), '–')
})

test('pressure, rain and chance of rain', () => {
  assert.equal(pressure(1013.25, 'metric'), '1013 hPa')
  assert.equal(pressure(1013.25, 'imperial'), '29.92 inHg')
  assert.equal(depth(7.5, 'metric'), '7.5 mm')
  assert.equal(depth(12.4, 'metric'), '12 mm')
  assert.equal(depth(25.4, 'imperial'), '1.00 in')
  assert.equal(depth(0.04, 'metric'), 'a trace')
  assert.equal(depth(0, 'metric'), null)
  assert.equal(chance(0.62), '60%')
  assert.equal(chance(0.03), '5%')
  assert.equal(chance(0.02), '0%')
  assert.equal(chance(null), null)
})

test('a bearing is named by the compass point it falls on', () => {
  assert.deepEqual(compass(0), { short: 'N', long: 'north' })
  assert.deepEqual(compass(250), { short: 'WSW', long: 'west-south-west' })
  assert.equal(compass(348.75).short, 'N')
  assert.equal(compass(348.74).short, 'NNW')
  assert.equal(compass(-90).short, 'W')
  assert.equal(compass(720).short, 'N')
  assert.equal(compass(null), null)
})

test('the dew point is the temperature itself in saturated air and lower in dry air', () => {
  assert.ok(Math.abs(dewPoint(20, 100) - 20) < 0.01)
  assert.ok(Math.abs(dewPoint(20, 50) - 9.3) < 0.2) // the usual textbook figure
  assert.ok(Math.abs(dewPoint(30, 70) - 23.9) < 0.2)
  assert.equal(dewPoint(20, 0), null)
  assert.equal(dewPoint(null, 50), null)
})

test('durations read as hours and minutes', () => {
  assert.equal(duration(9 * 3600000 + 31 * 60000), '9 h 31 min')
  assert.equal(duration(3600000 * 12), '12 h')
  assert.equal(duration(60000 * 45), '45 min')
  assert.equal(duration(null), null)
})

test('a place survives a trip through the address bar', () => {
  const place = { name: 'São Paulo', state: '', country: 'BR', lat: -23.5505, lon: -46.6333 }
  assert.deepEqual(placeFromSearch(searchFromPlace(place)), place)
  const withState = { name: 'Toronto', state: 'Ontario', country: 'CA', lat: 43.6532, lon: -79.3832 }
  assert.deepEqual(placeFromSearch(searchFromPlace(withState)), withState)
})

test('an address with bad coordinates names no place, and one with no name is named by its coordinates', () => {
  assert.equal(placeFromSearch(''), null)
  assert.equal(placeFromSearch('?lat=abc&lon=1&name=X'), null)
  assert.equal(placeFromSearch('?lat=95&lon=1&name=X'), null)
  assert.equal(placeFromSearch('?name=Toronto'), null)
  assert.equal(placeFromSearch('?lat=43.47&lon=-80.52').name, '43.47° N, 80.52° W')
  assert.equal(coordinateName(-33.87, 151.21), '33.87° S, 151.21° E')
})

test('a stored place is checked before it is used', () => {
  assert.equal(cleanPlace(null), null)
  assert.equal(cleanPlace({ name: '', lat: 1, lon: 1 }), null)
  assert.equal(cleanPlace({ name: 'X', lat: 'north', lon: 1 }), null)
  assert.deepEqual(cleanPlace({ name: '  Kyoto ', country: 'jp', lat: '35.011636', lon: 135.768029, extra: true }), { name: 'Kyoto', state: '', country: 'JP', lat: 35.0116, lon: 135.768 })
  assert.ok(samePlace({ lat: 43.6532, lon: -79.3832 }, { lat: 43.6549, lon: -79.3806 }))
  assert.ok(!samePlace({ lat: 43.65, lon: -79.38 }, { lat: 43.75, lon: -79.38 }))
})

test('a scale maps readings to pixels and back', () => {
  const y = linear([-10, 30], [200, 0])
  assert.equal(y(-10), 200)
  assert.equal(y(30), 0)
  assert.equal(y(10), 100)
  assert.equal(y.invert(100), 10)
  assert.deepEqual(bounds([2.2, 7.9], 5, 1), [0, 10])
  assert.deepEqual(bounds([4, 4.5], 5, 0.2), [-2.5, 7.5]) // a flat day still gets a span of two steps
  assert.deepEqual(ticks([-10, 10], 5), [-10, -5, 0, 5, 10])
})

test('the line through the readings never rises above the highest of them', () => {
  const points = [[0, 50], [10, 50], [20, 10], [30, 10], [40, 80], [50, 30]]
  const d = smoothPath(points)
  assert.ok(d.startsWith('M0,50C'))
  const ys = [...d.matchAll(/[ ,C](-?[\d.]+),(-?[\d.]+)/g)].map((match) => Number(match[2]))
  assert.ok(Math.min(...ys) >= 10 - 0.01 && Math.max(...ys) <= 80 + 0.01, `control points stray: ${Math.min(...ys)}..${Math.max(...ys)}`)
  assert.equal(smoothPath([]), '')
  assert.equal(smoothPath([[3, 4]]), 'M3,4')
})

test('cold is blue, hot is red, mild is neither, and the ends hold', () => {
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
  for (const theme of ['light', 'dark']) {
    const [r1, , b1] = rgb(tempColor(-15, theme))
    const [r2, , b2] = rgb(tempColor(35, theme))
    assert.ok(b1 > r1 + 60, `${theme} cold ${tempColor(-15, theme)}`)
    assert.ok(r2 > b2 + 60, `${theme} hot ${tempColor(35, theme)}`)
    const [r3, g3, b3] = rgb(tempColor(13, theme))
    assert.ok(Math.max(r3, g3, b3) - Math.min(r3, g3, b3) < 45, `${theme} mild ${tempColor(13, theme)}`)
    assert.equal(tempColor(-80, theme), tempColor(-25, theme))
    assert.equal(tempColor(70, theme), tempColor(42, theme))
    assert.match(tempColor(NaN, theme), /^#[0-9a-f]{6}$/)
  }
  assert.equal(tempColor(0, 'light'), '#3b8ad6') // a stop comes back as itself
})

test('the page is dark when it is night at the place, whatever the visitor’s own clock says', () => {
  const toronto = { place: { lat: 43.6532, lon: -79.3832 }, now: { condition: { sky: 'rain' } } }
  const noon = readSky(toronto, Date.UTC(2026, 10, 20, 17)) // midday in Toronto
  assert.equal(noon.light, 'day')
  assert.equal(noon.theme, 'light')
  assert.equal(noon.sky, 'rain')
  const night = readSky(toronto, Date.UTC(2026, 10, 21, 5)) // midnight in Toronto
  assert.equal(night.light, 'night')
  assert.equal(night.theme, 'dark')
  const dusk = readSky(toronto, Date.UTC(2026, 10, 20, 22)) // a quarter of an hour after sunset
  assert.equal(dusk.light, 'twilight')
  assert.equal(dusk.theme, 'light')
})

test('a browser that names no usable language still gets its dates and times', () => {
  const real = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  try {
    const when = Date.UTC(2026, 10, 20, 19, 30) / 1000 // a Friday afternoon in Toronto, five hours behind
    Object.defineProperty(globalThis, 'navigator', { value: { language: 'en-US@posix' }, configurable: true })
    assert.match(clock(when, -18000), /2:30/)
    assert.match(shortDate(when, -18000), /Fri/)
    assert.equal(countryName('CA'), 'Canada')
    Object.defineProperty(globalThis, 'navigator', { value: { language: 'fr-CA' }, configurable: true })
    assert.match(clock(when, -18000), /14 h 30/)
  } finally {
    if (real) Object.defineProperty(globalThis, 'navigator', real)
    else delete globalThis.navigator
  }
})

test('times are said to be on the place’s clock, by name when it has one', () => {
  assert.equal(timeName({ name: 'Toronto' }), 'Toronto time')
  assert.equal(timeName({ name: coordinateName(43.47, -80.52) }), 'local time')
  assert.equal(timeName(null), 'local time')
})

test('a page that shows the dashboard in a frame is told when it is drawn; on its own the dashboard tells nobody', () => {
  const heard = []
  const outer = { postMessage: (message, origin) => heard.push([message, origin]) }
  assert.equal(announceReady({ parent: outer }), true)
  assert.deepEqual(heard, [[{ app: 'weather-dashboard', state: 'ready' }, '*']])
  assert.equal(heard[0][0], READY)

  const alone = {}
  alone.parent = alone // a page that is not in a frame is its own parent
  assert.equal(announceReady(alone), false)
  assert.equal(announceReady({}), false)
  const refusing = {
    parent: {
      postMessage: () => {
        throw new Error('refused')
      },
    },
  }
  assert.equal(announceReady(refusing), false) // never an error on the page
})
