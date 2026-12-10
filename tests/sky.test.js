import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DEPTH, sunScales } from '../src/lib/sunchart.js'
import { skyLook } from '../src/sky/look.js'
import { LIGHTS, SKIES, css, hexToRgb, luminance, skyColours, skyColoursFor } from '../src/sky/palette.js'
import { skyAcross } from '../src/sky/strip.js'

// The sky the page draws: its colours, what the renderer is told to show, and the strip over the forecast.

const contrastWithWhite = (rgb) => 1.05 / (luminance(rgb) + 0.05)
const HEIGHTS = Array.from({ length: 45 }, (_, i) => -40 + i * 2.5) // the sun from 40° under the horizon to 70° over it

/** OKLCH hue and chroma of an sRGB colour. */
function hueOf([r, g, b]) {
  const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
  const [lr, lg, lb] = [lin(r), lin(g), lin(b)]
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb)
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb)
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb)
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  return { hue: ((Math.atan2(bb, a) * 180) / Math.PI + 360) % 360, chroma: Math.hypot(a, bb) }
}

test('white text passes WCAG AA on every colour of every sky, whatever the sun’s height', () => {
  for (const sky of SKIES) {
    for (const height of HEIGHTS) {
      const colours = skyColours(sky, height)
      for (const [name, rgb] of [['top', colours.top], ['mid', colours.mid], ['low', colours.low], ['ground', colours.ground], ...colours.bands.map((band, i) => [`band ${i + 1}`, band])]) {
        assert.ok(contrastWithWhite(rgb) >= 4.5, `${sky} at ${height}°: ${name} ${css(rgb)} is ${contrastWithWhite(rgb).toFixed(2)} to 1`)
      }
    }
  }
})

test('the sky is lightest at the horizon and each twilight band is a step darker, down to the ground', () => {
  for (const sky of SKIES) {
    for (const height of HEIGHTS) {
      const { top, low, ground, bands } = skyColours(sky, height)
      const steps = [low, ...bands, ground].map(luminance)
      steps.slice(1).forEach((value, i) => assert.ok(value <= steps[i] + 1e-6, `${sky} at ${height}°: step ${i + 1} is lighter than the one above it`))
      assert.ok(luminance(top) < luminance(low), `${sky} at ${height}°: overhead should be darker than the horizon`)
    }
  }
})

test('no sky colour is violet', () => {
  for (const sky of SKIES) {
    for (const height of HEIGHTS) {
      const { top, mid, low, ground, bands } = skyColours(sky, height)
      for (const rgb of [top, mid, low, ground, ...bands]) {
        const { hue, chroma } = hueOf(rgb)
        if (chroma > 0.02) assert.ok(hue < 268 || hue > 345, `${sky} at ${height}°: ${css(rgb)} has hue ${hue.toFixed(0)}`)
      }
    }
  }
})

test('the four named kinds of light are the palette’s own colours', () => {
  assert.equal(css(skyColoursFor('clear', 'day').mid), '#1e64c4')
  assert.equal(css(skyColoursFor('storm', 'night').mid), '#111723')
  assert.deepEqual(LIGHTS, ['day', 'low', 'twilight', 'night'])
  assert.deepEqual(hexToRgb('#ff0080').map((c) => Math.round(c * 255)), [255, 0, 128])
})

const reading = (kind, sky, clouds, wind = { speed: 5, deg: 270 }) => ({ condition: { kind, sky }, clouds, wind })
const look = (kind, sky, clouds, elevation, extra) => skyLook({ now: reading(kind, sky, clouds), elevation, sun: [900, 200], ...extra })

test('what the renderer is told stays within what it can draw', () => {
  const kinds = [['clear', 'clear', 2], ['few', 'clear', 18], ['scattered', 'clear', 40], ['clouds', 'cloudy', 70], ['overcast', 'overcast', 100], ['drizzle', 'rain', 90], ['rain', 'rain', 95], ['heavy-rain', 'rain', 100], ['thunder', 'storm', 100], ['snow', 'snow', 95], ['sleet', 'snow', 95], ['fog', 'fog', 85], ['haze', 'fog', 50], ['wind', 'overcast', 60]]
  for (const [kind, sky, clouds] of kinds) {
    for (const height of HEIGHTS) {
      const u = look(kind, sky, clouds, height)
      for (const name of ['cover', 'rain', 'snow', 'fog', 'stars', 'core', 'warm']) assert.ok(u[name] >= 0 && u[name] <= 1, `${kind} at ${height}°: ${name} is ${u[name]}`)
      assert.ok(u.glow >= 0 && u.glow <= 0.5, `${kind} at ${height}°: glow is ${u.glow}`)
      for (const name of ['top', 'low', 'hazeCol', 'glowCol', 'cloudLit', 'cloudShade']) u[name].forEach((c) => assert.ok(c >= 0 && c <= 1.001, `${kind} at ${height}°: ${name} has ${c}`))
      assert.ok(luminance(u.cloudLit) > luminance(u.cloudShade), `${kind} at ${height}°: cloud should be lighter on its sunny side`)
      // Behind the words the sky is held to this much light: white text on it is still 4.5 to 1 with the renderer's small overshoot.
      assert.ok(1.05 / (u.capL * 1.04 + 0.05) >= 4.5, `capL ${u.capL} is too bright for white text`)
      assert.ok(u.capR >= u.capL)
    }
  }
})

test('the weather reaches the sky: cloud from the reading, stars only on clear nights, the sun only when it is up', () => {
  assert.equal(look('clouds', 'cloudy', 70, 30).cover, 0.7)
  assert.equal(skyLook({ now: { condition: { kind: 'overcast', sky: 'overcast' }, clouds: null, wind: null }, elevation: 30, sun: [0, 0] }).cover, 1) // no cloud figure: the kind stands in
  assert.equal(look('clear', 'clear', 0, 40).stars, 0)
  assert.ok(look('clear', 'clear', 0, -30).stars > 0.95)
  assert.ok(look('overcast', 'overcast', 100, -30).stars < 0.11)
  assert.equal(look('clear', 'clear', 0, -5).core, 0)
  assert.equal(look('clear', 'clear', 0, 20).core, 1)
  assert.equal(look('overcast', 'overcast', 100, 20).core, 0) // the sun's disc does not show through full cloud
  assert.ok(look('clear', 'clear', 0, 30).glow > look('overcast', 'overcast', 100, 30).glow * 4)
  assert.equal(look('clear', 'clear', 0, -30).glow, 0)
  assert.ok(look('rain', 'rain', 95, 20).rain > 0 && look('rain', 'rain', 95, 20).snow === 0)
  assert.ok(look('snow', 'snow', 95, 20).snow > 0 && look('snow', 'snow', 95, 20).rain === 0)
  assert.equal(look('clear', 'clear', 0, 30, { calm: 1, lift: 0.35 }).lift, 0.35)
})

test('cloud drifts the way the wind blows', () => {
  // The field's offset runs against the motion: a negative x offset carries the cloud to the right.
  const from = (deg, speed = 5) => skyLook({ now: reading('clouds', 'cloudy', 70, { speed, deg }), elevation: 30, sun: [0, 0] }).wind
  assert.ok(from(270)[0] < 0, 'a west wind carries cloud east, to the right')
  assert.ok(from(90)[0] > 0, 'an east wind carries it left')
  assert.ok(Math.abs(from(180)[0]) < 1e-9 && from(180)[1] < 0, 'a south wind carries it away, toward the horizon')
  assert.ok(Math.hypot(...from(270, 20)) > Math.hypot(...from(270, 2)), 'a stronger wind is faster')
  assert.ok(Math.hypot(...from(270, 0)) > 0, 'even still air drifts a little')
})

test('the strip of sky over the forecast follows the forecast and the sun', () => {
  // Toronto, from 17:00 UTC (noon there) on 20 Nov 2026 for a day and a half, a step every three hours:
  // clear with no cloud for the first four steps, then rain under full cloud.
  const start = Date.UTC(2026, 10, 20, 17) / 1000
  const points = Array.from({ length: 13 }, (_, i) => ({ time: start + i * 10800, clouds: i < 4 ? 0 : 100, condition: i < 4 ? { sky: 'clear', kind: 'clear' } : { sky: 'rain', kind: 'rain' } }))
  const end = points.at(-1).time
  const across = skyAcross(points, 43.6532, -79.3832, start, end, 360) // one sample every six minutes

  assert.equal(across.length, 360)
  across.slice(1).forEach((at, i) => assert.ok(at.t > across[i].t))
  assert.ok(across[0].t > start && across.at(-1).t < end)

  const at = (unix) => across.reduce((best, item) => (Math.abs(item.t - unix) < Math.abs(best.t - unix) ? item : best))
  // noon: full daylight, no stars, no cloud, no rain
  assert.ok(at(start + 600).day > 0.99 && at(start + 600).stars === 0 && at(start + 600).cover < 0.01 && at(start + 600).rain === 0)
  // the weather turns between the fourth step and the fifth, and is halfway there halfway between them
  const halfway = at((points[3].time + points[4].time) / 2)
  assert.ok(Math.abs(halfway.cover - 0.5) < 0.03, `cover halfway is ${halfway.cover}`)
  assert.ok(halfway.rain > 0.25 && halfway.rain < 0.37)
  assert.ok(at(points[5].time + 300).cover > 0.99)
  // midnight in Toronto (05:00 UTC): dark, and the stars are hidden by the cloud
  const midnight = at(Date.UTC(2026, 10, 21, 5) / 1000)
  assert.equal(midnight.day, 0)
  assert.ok(midnight.stars < 0.11)
  // at 22:00 local on the first evening it is still clear: the stars are out
  assert.ok(at(Date.UTC(2026, 10, 21, 1) / 1000).stars > 0.3)
  // the colours are the palette's: at noon under a clear sky, the horizon is the clear day's
  const noon = skyColours('clear', 23)
  at(start + 600).low.forEach((c, k) => assert.ok(Math.abs(c - noon.low[k]) < 0.03))
})

test('the sun diagram’s scales: the day across, degrees up, and no deeper than the last twilight', () => {
  const dayStart = Date.UTC(2026, 10, 20, 5)
  const { x, y } = sunScales({ width: 600, horizon: 400, perDegree: 4, dayStart })
  assert.equal(x(dayStart), 0.75)
  assert.equal(x(dayStart + 86400000), 599.25)
  assert.equal(x(dayStart + 43200000), 300)
  assert.equal(y(0), 400)
  assert.equal(y(90), 40)
  assert.equal(y(-6), 424)
  assert.equal(y(-60), 400 + DEPTH * 4)
})
