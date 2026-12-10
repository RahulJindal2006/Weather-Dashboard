// The arithmetic of the globe, kept apart from the drawing so that it can be checked without a browser.
//
// The globe is drawn by ECharts GL, which puts the Earth's centre at the origin with the north pole up
// the y axis and the point 0° N, 0° E on the x axis (node_modules/echarts-gl/lib/coord/globe/Globe.js).
// Its camera circles the globe: `alpha` is how far above the equator it looks from, `beta` how far
// round, and looking at a longitude takes `beta = longitude + 90`.

const RAD = Math.PI / 180

/** A longitude brought into -180 (inclusive) to 180 (exclusive). */
export const wrapLon = (lon) => ((((lon + 180) % 360) + 360) % 360) - 180

const clampLat = (lat) => Math.max(-90, Math.min(90, lat))

/** Where a ray first meets a sphere of `radius` round the origin, or null if it passes it by. */
export function raySphere(origin, direction, radius) {
  const [ox, oy, oz] = origin
  const [dx, dy, dz] = direction
  const dd = dx * dx + dy * dy + dz * dz
  if (!dd) return null
  const b = ox * dx + oy * dy + oz * dz
  const c = ox * ox + oy * oy + oz * oz - radius * radius
  const under = b * b - dd * c
  if (under < 0) return null
  const t = (-b - Math.sqrt(under)) / dd
  if (t < 0) return null // the globe is behind the eye
  return [ox + dx * t, oy + dy * t, oz + dz * t]
}

/** The point on a globe of `radius` at a longitude and latitude. */
export function lonLatToPoint(lon, lat, radius = 1) {
  const level = Math.cos(lat * RAD) * radius
  const round = lon * RAD + Math.PI
  return [-level * Math.cos(round), Math.sin(lat * RAD) * radius, level * Math.sin(round)]
}

/** The longitude and latitude under a point on (or above, or inside) the globe. */
export function pointToLonLat([x, y, z]) {
  const far = Math.hypot(x, y, z)
  if (!far) return { lon: 0, lat: 0 }
  let round = Math.atan2(z, -x)
  if (round < 0) round += 2 * Math.PI
  return { lon: wrapLon(round / RAD - 180), lat: clampLat(Math.asin(y / far) / RAD) }
}

/** The camera angles that put a place in the middle of the globe. */
export const anglesFor = ({ lon, lat }) => ({ alpha: clampLat(lat), beta: lon + 90 })

/** The place in the middle of the globe for a pair of camera angles. */
export const centreOf = ({ alpha, beta }) => ({ lon: wrapLon(beta - 90), lat: clampLat(alpha) })

/** The angle equal to `target` (give or take whole turns) that is the shortest way round from `from`. */
export const nearestTurn = (from, target) => target + 360 * Math.round((from - target) / 360)

/** Whether a point on the globe faces an eye at `eye`, rather than being round the back. */
export function facesEye(point, eye) {
  const [x, y, z] = point
  return x * (eye[0] - x) + y * (eye[1] - y) + z * (eye[2] - z) > 0
}

/**
 * Where a point in the world lands on the picture: `view` and `projection` are the camera's two
 * matrices (16 numbers each, column by column, as WebGL keeps them) and `box` the picture's
 * `{ x, y, width, height }`. Null for a point behind the eye.
 */
export function toScreen(point, view, projection, box) {
  const through = (m, [x, y, z, w]) => [m[0] * x + m[4] * y + m[8] * z + m[12] * w, m[1] * x + m[5] * y + m[9] * z + m[13] * w, m[2] * x + m[6] * y + m[10] * z + m[14] * w, m[3] * x + m[7] * y + m[11] * z + m[15] * w]
  const seen = through(projection, through(view, [point[0], point[1], point[2], 1]))
  if (seen[3] <= 0) return null
  return { x: box.x + ((seen[0] / seen[3] + 1) / 2) * box.width, y: box.y + ((1 - seen[1] / seen[3]) / 2) * box.height }
}

// ── The flat map the globe is wrapped in: longitude across, latitude down, twice as wide as tall ──
/** Where a longitude and latitude fall on a map `width` wide. */
export const toMap = (lon, lat, width) => [((lon + 180) / 360) * width, ((90 - lat) / 180) * (width / 2)]

/** The longitude and latitude at a point on a map `width` wide. */
export const fromMap = (x, y, width) => ({ lon: wrapLon((x / width) * 360 - 180), lat: clampLat(90 - (y / (width / 2)) * 180) })

/**
 * A ring of [lon, lat] points laid out without breaks. Map data keeps every longitude between -180 and
 * 180, so a coast that crosses the 180th meridian jumps from one edge of the map to the other; here
 * each longitude carries on from the one before instead, and may run past 180. A ring that goes all
 * the way round the globe (Antarctica) is closed by way of the pole it surrounds.
 */
export function unwrapRing(ring) {
  let carried = 0
  const out = ring.map(([lon, lat], i) => {
    if (i > 0) {
      const step = lon - ring[i - 1][0]
      if (step > 180) carried -= 360
      else if (step < -180) carried += 360
    }
    return [lon + carried, lat]
  })
  const first = out[0]
  const last = out[out.length - 1]
  if (out.length > 2 && Math.abs(last[0] - first[0]) > 180) {
    const pole = out.reduce((sum, point) => sum + point[1], 0) < 0 ? -90 : 90
    out.push([last[0], pole], [first[0], pole])
  }
  return out
}

/** How far a shape of unbroken rings reaches: `[west, east]`, either of which may be past 180. */
export function reachOf(rings) {
  let west = Infinity
  let east = -Infinity
  for (const ring of rings) {
    for (const [lon] of ring) {
      if (lon < west) west = lon
      if (lon > east) east = lon
    }
  }
  return [west, east]
}

/**
 * Whether a point is inside any of a set of shapes. Each shape is a list of unbroken rings (see
 * `unwrapRing`); a ring inside another is a hole. The point is tried a whole turn either way as well,
 * for shapes that run past the edge of the map.
 */
export function insidePolygons(polygons, lon, lat) {
  const within = (rings, x) => {
    let inside = false
    for (const ring of rings) {
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi, yi] = ring[i]
        const [xj, yj] = ring[j]
        if (yi > lat !== yj > lat && x < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside
      }
    }
    return inside
  }
  for (const rings of polygons) {
    const [west, east] = reachOf(rings)
    if (within(rings, lon) || (east > 180 && within(rings, lon + 360)) || (west < -180 && within(rings, lon - 360))) return true
  }
  return false
}

/**
 * A spot chosen evenly over the part of the globe between two latitudes, from two numbers between 0
 * and 1 (so the same pair always gives the same spot).
 */
export function spotFrom(a, b, south = -90, north = 90) {
  const low = Math.sin(south * RAD)
  const high = Math.sin(north * RAD)
  return { lon: wrapLon(a * 360 - 180), lat: Math.asin(low + (high - low) * b) / RAD }
}
