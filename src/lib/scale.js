// The arithmetic behind the charts: mapping readings to pixels and drawing a line through points.

/** A function from a range of readings to a range of pixels. */
export function linear([d0, d1], [r0, r1]) {
  const span = d1 - d0 || 1
  const scale = (value) => r0 + ((value - d0) / span) * (r1 - r0)
  scale.invert = (pixel) => d0 + ((pixel - r0) / (r1 - r0 || 1)) * span
  return scale
}

export const clamp = (value, low, high) => Math.max(low, Math.min(high, value))

/** The lowest and highest readings pushed out to whole steps, with room so a line never touches the edge. */
export function bounds(values, step = 5, pad = 1) {
  const low = Math.min(...values)
  const high = Math.max(...values)
  let floor = Math.floor((low - pad) / step) * step
  let ceil = Math.ceil((high + pad) / step) * step
  if (ceil - floor < step * 2) {
    floor -= step / 2
    ceil += step / 2
  }
  return [floor, ceil]
}

/** Evenly spaced round values between two bounds. */
export function ticks([low, high], step) {
  const out = []
  for (let value = Math.ceil(low / step) * step; value <= high + 1e-9; value += step) out.push(Math.round(value * 1000) / 1000)
  return out
}

/**
 * A smooth SVG path through points `[[x, y], ...]` that never overshoots them: between two readings
 * the line stays between those readings, so a peak on the chart is a peak in the data
 * (monotone cubic interpolation, after Fritsch and Carlson).
 */
export function smoothPath(points) {
  const n = points.length
  if (n === 0) return ''
  if (n === 1) return `M${points[0][0]},${points[0][1]}`
  const dx = []
  const slope = []
  for (let i = 0; i < n - 1; i += 1) {
    dx.push(points[i + 1][0] - points[i][0])
    slope.push((points[i + 1][1] - points[i][1]) / (dx[i] || 1))
  }
  const tangent = [slope[0]]
  for (let i = 1; i < n - 1; i += 1) tangent.push(slope[i - 1] * slope[i] <= 0 ? 0 : (slope[i - 1] + slope[i]) / 2)
  tangent.push(slope[n - 2])
  for (let i = 0; i < n - 1; i += 1) {
    if (slope[i] === 0) {
      tangent[i] = 0
      tangent[i + 1] = 0
      continue
    }
    const a = tangent[i] / slope[i]
    const b = tangent[i + 1] / slope[i]
    const reach = a * a + b * b
    if (reach > 9) {
      const scale = 3 / Math.sqrt(reach)
      tangent[i] = scale * a * slope[i]
      tangent[i + 1] = scale * b * slope[i]
    }
  }
  const r = (value) => Math.round(value * 100) / 100
  let d = `M${r(points[0][0])},${r(points[0][1])}`
  for (let i = 0; i < n - 1; i += 1) {
    const third = dx[i] / 3
    d += `C${r(points[i][0] + third)},${r(points[i][1] + tangent[i] * third)} ${r(points[i + 1][0] - third)},${r(points[i + 1][1] - tangent[i + 1] * third)} ${r(points[i + 1][0])},${r(points[i + 1][1])}`
  }
  return d
}
