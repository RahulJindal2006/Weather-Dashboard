import assert from 'node:assert/strict'
import { test } from 'node:test'
import { subsolarPoint, sunElevation } from '../shared/sun.js'
import { LAND, isLand, randomLandSpot } from '../src/globe/earth.js'
import { anglesFor, centreOf, facesEye, fromMap, insidePolygons, lonLatToPoint, nearestTurn, pointToLonLat, raySphere, reachOf, spotFrom, toMap, toScreen, unwrapRing, wrapLon } from '../src/globe/geometry.js'

// The globe's arithmetic: which place is under a point of the picture, where a place is on the picture,
// what is land, and where the sun is overhead. None of it needs a browser.

const near = (a, b, within = 1e-6) => assert.ok(Math.abs(a - b) <= within, `${a} is not within ${within} of ${b}`)

test('a place on the globe and the point it is drawn at go there and back', () => {
  for (const [lon, lat] of [[0, 0], [-80.52, 43.47], [139.69, 35.69], [-179.5, -16.5], [179.9, 70], [18.4, -33.9], [0, 89], [-120, -89]]) {
    const back = pointToLonLat(lonLatToPoint(lon, lat, 99))
    near(back.lon, lon, 1e-9)
    near(back.lat, lat, 1e-9)
  }
  // the frame is the drawing library's: 0° N 0° E on the x axis, the north pole up the y axis
  assert.deepEqual(lonLatToPoint(0, 0, 100).map((v) => Math.round(v)), [100, 0, 0])
  assert.deepEqual(lonLatToPoint(0, 90, 100).map((v) => Math.round(v)), [0, 100, 0])
  assert.deepEqual(lonLatToPoint(90, 0, 100).map((v) => Math.round(v)), [0, 0, -100])
  assert.deepEqual(pointToLonLat([0, 0, 0]), { lon: 0, lat: 0 }) // never NaN
})

test('a ray from the eye finds the near side of the globe, or nothing', () => {
  assert.deepEqual(raySphere([0, 0, 300], [0, 0, -1], 100), [0, 0, 100])
  assert.deepEqual(raySphere([0, 0, 300], [0, 0, -5], 100), [0, 0, 100]) // the ray's length does not matter
  assert.equal(raySphere([150, 0, 300], [0, 0, -1], 100), null) // passes beside it
  assert.equal(raySphere([0, 0, 300], [0, 0, 1], 100), null) // looks away from it
  assert.equal(raySphere([0, 0, 300], [0, 0, 0], 100), null)
  const edge = raySphere([99.999, 0, 300], [0, 0, -1], 100)
  near(Math.hypot(...edge), 100, 1e-6)
  // a click in the middle of a globe that faces Waterloo picks Waterloo
  const eye = lonLatToPoint(-80.52, 43.47, 250)
  const picked = pointToLonLat(raySphere(eye, eye.map((v) => -v), 99))
  near(picked.lon, -80.52, 1e-9)
  near(picked.lat, 43.47, 1e-9)
})

test('the camera angles for a place put that place in the middle, the short way round', () => {
  assert.deepEqual(anglesFor({ lon: 31.2, lat: 30 }), { alpha: 30, beta: 121.2 })
  const there = centreOf(anglesFor({ lon: 139.69, lat: 35.69 }))
  near(there.lon, 139.69, 1e-9)
  near(there.lat, 35.69, 1e-9)
  near(centreOf({ alpha: 10, beta: 90 + 360 * 3 + 190 }).lon, -170, 1e-9) // any number of whole turns
  assert.equal(nearestTurn(370, 10), 370) // already there, one turn on
  assert.equal(nearestTurn(350, 10), 370) // 20 degrees on, not 340 back
  assert.equal(nearestTurn(-200, 170), -190)
  assert.equal(nearestTurn(0, 180), 180)
  assert.equal(wrapLon(180), -180)
  assert.equal(wrapLon(-181), 179)
  assert.equal(wrapLon(540), -180)
})

test('a place is on the picture only while it faces the eye, and lands where the camera puts it', () => {
  const eye = [0, 0, 250]
  assert.equal(facesEye([0, 0, 99], eye), true)
  assert.equal(facesEye([0, 0, -99], eye), false)
  assert.equal(facesEye([99, 0, 0], eye), false) // exactly side on is past the edge of what the eye sees
  // a camera at z = 250 looking down -z with a square 90 degree view: the globe's near point is dead centre
  const view = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, -250, 1]
  const projection = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1.002, -1, 0, 0, -0.2, 0]
  const box = { x: 0, y: 0, width: 600, height: 600 }
  assert.deepEqual(toScreen([0, 0, 99], view, projection, box), { x: 300, y: 300 })
  const right = toScreen([50, 0, 85], view, projection, box)
  near(right.x, 300 + (50 / 165) * 300, 1e-9) // 50 across at 165 from the eye
  near(right.y, 300, 1e-9)
  assert.ok(toScreen([0, 50, 85], view, projection, box).y < 300) // north is up
  assert.equal(toScreen([0, 0, 400], view, projection, box), null) // behind the eye
})

test('the flat map is longitude across and latitude down, twice as wide as tall', () => {
  assert.deepEqual(toMap(-180, 90, 2048), [0, 0])
  assert.deepEqual(toMap(0, 0, 2048), [1024, 512])
  assert.deepEqual(toMap(180, -90, 2048), [2048, 1024])
  assert.deepEqual(fromMap(1024, 512, 2048), { lon: 0, lat: 0 })
  const spot = fromMap(...toMap(-80.52, 43.47, 2048), 2048)
  near(spot.lon, -80.52, 1e-9)
  near(spot.lat, 43.47, 1e-9)
  assert.equal(fromMap(0, -5, 2048).lat, 90) // off the top is still the pole
})

test('a coast that crosses the 180th meridian is laid out unbroken, and one that circles a pole is closed by it', () => {
  const fiji = unwrapRing([[178, -17], [180, -17], [-180, -16], [-179, -16], [178, -17]])
  assert.deepEqual(fiji.map(([lon]) => lon), [178, 180, 180, 181, 178])
  const plain = [[10, 10], [20, 10], [20, 20], [10, 10]]
  assert.deepEqual(unwrapRing(plain), plain)
  const cap = unwrapRing([[-180, -80], [0, -70], [180, -80], [-180, -80]])
  assert.deepEqual(cap, [[-180, -80], [0, -70], [180, -80], [180, -80], [180, -90], [-180, -90]])
  assert.deepEqual(reachOf([fiji]), [178, 181])
  assert.equal(insidePolygons([[fiji]], 179, -16.8), true)
  assert.equal(insidePolygons([[fiji]], -179.5, -16.1), true) // the part past the edge, asked for the usual way
  assert.equal(insidePolygons([[fiji]], 170, -16.5), false)
  assert.equal(insidePolygons([[cap]], 57, -88), true) // the pole itself is inside
  assert.equal(insidePolygons([[cap]], 57, -60), false)
  const ringed = [[[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]], [[4, 4], [6, 4], [6, 6], [4, 6], [4, 4]]]
  assert.equal(insidePolygons([ringed], 2, 2), true)
  assert.equal(insidePolygons([ringed], 5, 5), false) // a ring inside a ring is a hole
})

test('the map knows land from sea', () => {
  assert.ok(LAND.length > 100)
  const land = { Waterloo: [-80.52, 43.47], Brasilia: [-47.9, -15.8], Novosibirsk: [82.9, 55], 'Alice Springs': [133.9, -23.7], Kinshasa: [15.3, -4.3], 'the South Pole': [0, -89.5], 'Marie Byrd Land': [-120, -80], Chukotka: [-172, 66], Greenland: [-42, 72] }
  for (const [name, [lon, lat]] of Object.entries(land)) assert.equal(isLand(lon, lat), true, name)
  const sea = { 'the Gulf of Guinea': [0, 0], 'the mid Atlantic': [-30, 0], 'the North Pacific': [-150, 30], 'the Indian Ocean': [80, -30], 'the Arctic Ocean': [0, 88], 'the Southern Ocean': [100, -60], 'the Tasman Sea': [160, -40], 'the Bering Sea': [-178, 58] }
  for (const [name, [lon, lat]] of Object.entries(sea)) assert.equal(isLand(lon, lat), false, name)
})

test('a random spot is on land, between 56° S and 72° N, to two decimals, and the same numbers give the same spot', () => {
  let seed = 7
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < 40; i += 1) {
    const spot = randomLandSpot(random)
    assert.equal(isLand(spot.lon, spot.lat), true, JSON.stringify(spot))
    assert.ok(spot.lat >= -56 && spot.lat <= 72, JSON.stringify(spot))
    assert.equal(spot.lon, Math.round(spot.lon * 100) / 100)
  }
  assert.deepEqual(spotFrom(0.5, 0.5), { lon: 0, lat: 0 })
  near(spotFrom(0, 0, -56, 72).lat, -56, 1e-9)
  near(spotFrom(0.999999, 1, -56, 72).lat, 72, 1e-9)
  const first = randomLandSpot(() => 0.3)
  assert.deepEqual(randomLandSpot(() => 0.3), first)
})

test('the sun is straight overhead where the page says it is', () => {
  for (const iso of ['2026-11-26T17:10:00Z', '2026-06-21T12:00:00Z', '2026-03-20T00:00:00Z', '2027-01-03T06:30:00Z', '2026-12-21T23:59:00Z']) {
    const ms = Date.parse(iso)
    const { lat, lon } = subsolarPoint(ms)
    assert.ok(lon >= -180 && lon < 180 && Math.abs(lat) < 23.5, iso)
    assert.ok(sunElevation(ms, lat, lon) > 89.99, `${iso}: ${sunElevation(ms, lat, lon)}`)
    assert.ok(sunElevation(ms, -lat, wrapLon(lon + 180)) < -89.99, `${iso}: midnight on the far side`)
  }
  // near the June solstice it is over the Tropic of Cancer; at noon in Greenwich it is near the prime meridian
  const june = subsolarPoint(Date.parse('2026-06-21T12:00:00Z'))
  near(june.lat, 23.43, 0.05)
  near(june.lon, 0, 1) // the sundial runs a minute or two fast or slow
  // and it goes round once a day, westward
  const later = subsolarPoint(Date.parse('2026-06-21T18:00:00Z'))
  near(later.lon, june.lon - 90, 0.2)
})
