import { sunElevation } from '../../shared/sun.js'
import { COVER, RAIN, SNOW } from './look.js'
import { skyColours } from './palette.js'

// The sky over the forecast, as one long ribbon: for every moment across it, the colour of the weather
// forecast for then in the light the sun will give then. Day, dusk, night and dawn can be read straight
// off it, and so can a clear day from a grey one. It is the hero's sky seen edge-on through five days,
// painted once on a plain 2D canvas; nothing in it moves.

const clamp = (value, low, high) => Math.max(low, Math.min(high, value))
const smooth = (low, high, value) => {
  const t = clamp((value - low) / (high - low), 0, 1)
  return t * t * (3 - 2 * t)
}

const coverOf = (point) => clamp(typeof point.clouds === 'number' ? point.clouds / 100 : (COVER[point.condition.kind] ?? 0.5), 0, 1)

/**
 * What the sky is like at each of `count` moments, evenly spaced from `t0` to `t1` (Unix seconds).
 * `points` are the forecast in time order; between two of them the weather turns from one to the other.
 */
export function skyAcross(points, lat, lon, t0, t1, count) {
  // The palette stops changing once the sun is well up or well down, and between those a quarter of a
  // degree is finer than the eye: so few distinct colours are ever worked out.
  const cache = new Map()
  const colours = (sky, elevation) => {
    const step = Math.round(clamp(elevation, -10.5, 11.5) * 4)
    const key = `${sky}|${step}`
    if (!cache.has(key)) cache.set(key, skyColours(sky, step / 4))
    return cache.get(key)
  }
  const out = []
  let step = 0
  for (let i = 0; i < count; i += 1) {
    const t = t0 + ((i + 0.5) / count) * (t1 - t0)
    while (step < points.length - 2 && points[step + 1].time <= t) step += 1
    const a = points[step]
    const b = points[Math.min(step + 1, points.length - 1)]
    const f = smooth(0, 1, b.time > a.time ? (t - a.time) / (b.time - a.time) : 0)
    const elevation = sunElevation(t * 1000, lat, lon)
    const ca = colours(a.condition.sky, elevation)
    const cb = colours(b.condition.sky, elevation)
    const mixed = (name) => ca[name].map((value, k) => value + (cb[name][k] - value) * f)
    const between = (from, to) => from + (to - from) * f
    const cover = between(coverOf(a), coverOf(b))
    out.push({
      t,
      top: mixed('top'),
      low: mixed('low'),
      cover,
      rain: between(RAIN[a.condition.kind] ?? 0, RAIN[b.condition.kind] ?? 0),
      snow: between(SNOW[a.condition.kind] ?? 0, SNOW[b.condition.kind] ?? 0),
      day: smooth(-6, 8, elevation),
      stars: (1 - smooth(-9, -3, elevation)) * (1 - 0.9 * cover),
    })
  }
  return out
}

/**
 * The stretches of one kind of weather across the forecast, for putting a picture of that weather on
 * each: `[{ kind, isDay, from, to }]`. Each step speaks for the time nearest to it.
 */
export function weatherRuns(points) {
  const out = []
  points.forEach((point, i) => {
    const from = i === 0 ? point.time : (points[i - 1].time + point.time) / 2
    const to = i === points.length - 1 ? point.time : (point.time + points[i + 1].time) / 2
    const { kind, isDay } = point.condition
    const run = out.at(-1)
    if (run && run.kind === kind && run.isDay === isDay) run.to = to
    else if (to > from) out.push({ kind, isDay, from, to })
  })
  return out
}

/**
 * Paints the ribbon. `width` and `height` are its size in CSS pixels; `marks` are the places across it
 * (in CSS pixels) where one day ends and the next begins.
 */
export function drawStrip(canvas, { points, lat, lon, t0, t1, width, height, marks = [] }) {
  const ctx = canvas.getContext('2d')
  if (!ctx || points.length < 2 || width < 2) return false
  const scale = Math.min(window.devicePixelRatio || 1, 2)
  const W = Math.max(2, Math.round(width * scale))
  const H = Math.max(2, Math.round(height * scale))
  canvas.width = W
  canvas.height = H

  const across = skyAcross(points, lat, lon, t0, t1, W)
  const image = ctx.createImageData(W, H)
  const px = image.data
  for (let j = 0; j < H; j += 1) {
    const down = ((j + 0.5) / H) ** 0.85 // darker overhead, lighter toward the horizon, as in the sky itself
    for (let i = 0; i < W; i += 1) {
      const { top, low } = across[i]
      const o = (j * W + i) * 4
      px[o] = (top[0] + (low[0] - top[0]) * down) * 255
      px[o + 1] = (top[1] + (low[1] - top[1]) * down) * 255
      px[o + 2] = (top[2] + (low[2] - top[2]) * down) * 255
      px[o + 3] = 255
    }
  }
  ctx.putImageData(image, 0, 0)

  // midnight, where one day meets the next
  ctx.fillStyle = 'rgb(255 255 255 / 0.55)'
  for (const mark of marks) ctx.fillRect(Math.round(mark * scale), 0, Math.max(1, Math.round(scale)), H)
  return true
}
