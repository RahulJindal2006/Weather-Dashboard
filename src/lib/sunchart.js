import { DAY_MS } from '../../shared/sun.js'
import { linear } from './scale.js'

// The sun diagram's two scales, shared by the diagram itself and by the rendered sky behind it, so
// that the sky's glow sits exactly where the diagram draws the sun.

export const DEPTH = 18 // degrees below the horizon the diagram reaches: the end of astronomical twilight

/** `x` maps a time in the local day to pixels across; `y` maps the sun's height in degrees to pixels down. */
export function sunScales({ width, horizon, perDegree, dayStart }) {
  const x = linear([dayStart, dayStart + DAY_MS], [0.75, Math.max(2, width - 0.75)])
  const y = (degrees) => horizon - Math.max(degrees, -DEPTH) * perDegree
  return { x, y }
}
