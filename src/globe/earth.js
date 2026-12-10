// The Earth's surface as a flat map, drawn here from coastlines and borders rather than fetched as a
// photograph: it weighs a tenth as much, it is sharp at any size, and it is in the page's own colours.
//
// The shapes are Natural Earth's 1:110 million set (public domain), as packed by the world-atlas package.
import { feature, mesh } from 'topojson-client'
import world from 'world-atlas/countries-110m.json' with { type: 'json' }
import { insidePolygons, reachOf, spotFrom, toMap, unwrapRing } from './geometry.js'

const land = feature(world, world.objects.land)
const borders = mesh(world, world.objects.countries, (a, b) => a !== b)

/** Every landmass as a list of rings of [longitude, latitude], each laid out unbroken (see `unwrapRing`). */
export const LAND = (land.features ? land.features.flatMap((piece) => polygonsOf(piece.geometry)) : polygonsOf(land.geometry)).map((rings) => rings.map(unwrapRing))

function polygonsOf(geometry) {
  if (!geometry) return []
  return geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.type === 'MultiPolygon' ? geometry.coordinates : []
}

/** Whether a spot is on land (to within the coarseness of the coastline: a few tens of kilometres). */
export const isLand = (lon, lat) => insidePolygons(LAND, lon, lat)

/**
 * A spot on land between 56° S and 72° N, where nearly everybody lives. `random` gives numbers from 0
 * to 1. Land is under a third of that band, so a few tries find some; the last try is returned whatever it is.
 */
export function randomLandSpot(random = Math.random) {
  let spot = null
  for (let tries = 0; tries < 60; tries += 1) {
    spot = spotFrom(random(), random(), -56, 72)
    if (isLand(spot.lon, spot.lat)) break
  }
  return { lon: Math.round(spot.lon * 100) / 100, lat: Math.round(spot.lat * 100) / 100 }
}

export const COLOURS = {
  sea: '#1c57b6',
  land: '#e6ecf5',
  border: 'rgb(12 20 32 / 0.3)',
  grid: 'rgb(255 255 255 / 0.16)',
}

/**
 * Draws the map `width` pixels wide (and half as tall) on a new canvas: sea, a line every 30 degrees,
 * the land over them, and the borders between countries.
 */
export function drawEarth(width = 2048, colours = COLOURS) {
  const height = width / 2
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')

  ctx.fillStyle = colours.sea
  ctx.fillRect(0, 0, width, height)

  ctx.strokeStyle = colours.grid
  ctx.lineWidth = Math.max(1, width / 1400)
  ctx.beginPath()
  // the meridians stop short of the poles, where they would run together into a blot
  for (let lon = -180; lon <= 180; lon += 30) {
    const [x, top] = toMap(lon, 80, width)
    ctx.moveTo(x, top)
    ctx.lineTo(x, height - top)
  }
  for (let lat = -60; lat <= 60; lat += 30) {
    const [, y] = toMap(0, lat, width)
    ctx.moveTo(0, y)
    ctx.lineTo(width, y)
  }
  ctx.stroke()

  const trace = (line, turn = 0) =>
    line.forEach(([lon, lat], i) => {
      const [x, y] = toMap(lon + turn, lat, width)
      if (i === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    })

  // A shape that runs past an edge of the map (Antarctica goes all the way round; a few coasts cross the
  // 180th meridian) is drawn again a whole turn over, so that the part past the edge comes in at the other.
  ctx.fillStyle = colours.land
  for (const rings of LAND) {
    const [west, east] = reachOf(rings)
    for (const turn of [0, ...(east > 180 ? [-360] : []), ...(west < -180 ? [360] : [])]) {
      ctx.beginPath()
      for (const ring of rings) {
        trace(ring, turn)
        ctx.closePath()
      }
      ctx.fill('evenodd')
    }
  }

  ctx.strokeStyle = colours.border
  ctx.lineWidth = Math.max(1, width / 2400)
  ctx.lineJoin = 'round'
  ctx.beginPath()
  for (const line of borders.coordinates) trace(line)
  ctx.stroke()

  return canvas
}

/**
 * The same map as an address the globe's drawing library can load: it keeps a picture it was given by
 * address, where one it was handed directly is dropped the next time anything about the globe changes.
 * Resolves to `{ url, free }`; call `free()` when the globe is gone.
 */
export function earthPicture(width = 2048, colours = COLOURS) {
  return new Promise((resolve, reject) => {
    drawEarth(width, colours).toBlob((blob) => {
      if (!blob) return reject(new Error('The map could not be drawn.'))
      const url = URL.createObjectURL(blob)
      resolve({ url, free: () => URL.revokeObjectURL(url) })
    }, 'image/png')
  })
}
