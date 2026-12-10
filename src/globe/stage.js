// The globe itself: the Earth drawn by ECharts GL (https://echarts.apache.org, its "globe"), which
// the visitor turns by dragging. This file is what knows that library; the rest of the page asks it
// plain questions: which place is under this point of the picture, where on the picture is this place.
import * as echarts from 'echarts/core'
import { CanvasRenderer } from 'echarts/renderers'
import { GlobeComponent } from 'echarts-gl/components'
import graphicGL from 'echarts-gl/lib/util/graphicGL'
import { earthPicture } from './earth.js'
import { anglesFor, centreOf, facesEye, lonLatToPoint, nearestTurn, pointToLonLat, raySphere, toScreen } from './geometry.js'

echarts.use([CanvasRenderer, GlobeComponent])

const RADIUS = 100 // the globe, in the library's own units
const SURFACE = 0.99 // the library draws the surface a hair inside that
const STAND_OFF = 152 // how far from the surface the eye is: the globe fills nine tenths of its box
const SUN = 0.56 // the light of the real sun, on the half of the Earth that has it
const SKY = 0.32 // light that reaches everywhere, so the night side is never black
const LAMP = 0.26 // a light from where the eye is, so the night side is still a ball and not a disc
const MOONLIT = '#a8c0ff' // the colour of those two: the night side is blue, not grey
const TURN = 3 // degrees a second, when the globe turns by itself
const GLIDE_MS = 800 // the turn to a chosen place
const CLAMP = 33071 // WebGL's CLAMP_TO_EDGE

/** Whether this browser can draw the globe at all. */
export function canDrawGlobe() {
  try {
    const canvas = document.createElement('canvas')
    return Boolean(canvas.getContext('webgl') || canvas.getContext('experimental-webgl'))
  } catch {
    return false
  }
}

/** Resolves once the picture at `url` has been read and decoded, so that using it again is quick. */
function loaded(url) {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve()
    image.onerror = () => reject(new Error('The map could not be read.'))
    image.src = url
  })
}

/**
 * Puts a globe in `element`, looking at `lookAt` (`{ lon, lat }`), lit as the Earth is at `time`.
 * `onMove` is called whenever the view changes. Resolves to the globe once its first picture is on
 * screen; rejects if the browser cannot draw it.
 */
export async function createGlobe(element, { lookAt = { lon: 0, lat: 20 }, turning = false, time = Date.now(), onMove } = {}) {
  const ratio = Math.min(window.devicePixelRatio || 1, 1.5)
  const across = Math.min(element.clientWidth, element.clientHeight) * ratio
  const map = await earthPicture(across > 760 ? 4096 : 2048)
  await loaded(map.url)
  const chart = echarts.init(element, null, { devicePixelRatio: ratio })
  let angles = anglesFor(lookAt)
  let gone = false

  // every later change says "no gliding" unless it is the turn to a chosen place: while the library
  // glides it ignores the visitor's hand
  const set = (globe) => !gone && chart.setOption({ globe: { ...globe, viewControl: { animation: false, ...globe.viewControl } } })

  chart.setOption({
    globe: {
      baseTexture: map.url,
      environment: 'none',
      shading: 'lambert',
      globeRadius: RADIUS,
      light: { main: { intensity: SUN, time: new Date(time) }, ambient: { intensity: SKY, color: MOONLIT } },
      viewControl: {
        ...angles,
        distance: STAND_OFF,
        autoRotate: turning,
        autoRotateSpeed: TURN,
        autoRotateDirection: 'ccw',
        autoRotateAfterStill: 3,
        zoomSensitivity: 0,
        panSensitivity: 0,
        rotateSensitivity: 1.3, // at this the land under the pointer nearly keeps up with it
        damping: 0.8,
        animation: false,
      },
    },
  })

  const system = () => chart.getModel().getComponent('globe')?.coordinateSystem
  if (!system()?.viewGL?.camera || element.querySelector('.ecgl-nowebgl')) {
    chart.dispose()
    map.free()
    throw new Error('The globe could not be drawn here.')
  }

  // The library draws a blank globe until it has read the map for itself (a moment: the map is already
  // in memory). The globe is handed over once the map is on it, or after a second if that cannot be told.
  await new Promise((resolve) => {
    const began = performance.now()
    const mapped = () => {
      try {
        const material = chart.getViewOfComponentModel(chart.getModel().getComponent('globe'))._earthMesh.material
        if (!material.isTextureEnabled('diffuseMap')) return false
        // The map does not repeat from top to bottom: left to repeat, the library blends the Arctic Ocean
        // into the South Pole and Antarctica into the North, a small cross at each.
        const picture = material.get('diffuseMap')
        if (picture && picture.wrapT !== CLAMP) {
          picture.wrapT = CLAMP
          picture.dirty()
        }
        return true
      } catch {
        return performance.now() - began > 300
      }
    }
    const look = () => (gone || mapped() || performance.now() - began > 1000 ? requestAnimationFrame(() => resolve()) : requestAnimationFrame(look))
    look()
  })

  // The lamp at the eye. The library lights its globe with the sun and nothing else; this adds a second
  // light to its scene, and keeps it where the eye is as the globe is turned. If the library ever stops
  // allowing that, the globe is simply drawn without it.
  let lamp = null
  const aimLamp = () => {
    if (!lamp) return
    const camera = system().viewGL.camera
    camera.update()
    lamp.position.copy(camera.getWorldPosition())
    lamp.lookAt(graphicGL.Vector3.ZERO)
  }
  try {
    lamp = new graphicGL.DirectionalLight({ intensity: LAMP, color: graphicGL.parseColor(MOONLIT).slice(0, 3), castShadow: false })
    system().viewGL.add(lamp)
    aimLamp()
    chart.getZr().refresh()
  } catch {
    lamp = null
  }

  chart.on('globecamerachanged', (change) => {
    if (typeof change.alpha === 'number' && typeof change.beta === 'number') angles = { alpha: change.alpha, beta: change.beta }
    aimLamp()
    onMove?.()
  })

  return {
    /** The place under a point of the picture (in CSS pixels from its top left), or null for open space. */
    spotAt(x, y) {
      const globe = system()
      // the library fills in a ray it is handed: where the eye is, and which way this point of the picture looks
      const ray = { origin: { array: [0, 0, 0] }, direction: { array: [0, 0, 0] } }
      globe.viewGL.castRay(x, y, ray)
      const hit = raySphere(ray.origin.array, ray.direction.array, globe.radius * SURFACE)
      return hit ? pointToLonLat(hit) : null
    },
    /** Where a place is on the picture now, or null while it is round the back. */
    where(spot) {
      const globe = system()
      const camera = globe.viewGL.camera
      camera.update()
      const point = lonLatToPoint(spot.lon, spot.lat, globe.radius * SURFACE)
      if (!facesEye(point, Array.from(camera.getWorldPosition().array))) return null
      return toScreen(point, camera.viewMatrix.array, camera.projectionMatrix.array, globe.viewGL.viewport)
    },
    /** The place in the middle of the picture. */
    centre: () => centreOf(angles),
    /** Turns the globe to put a place in the middle: the short way round, gliding if asked. */
    look(spot, glide = true) {
      const to = anglesFor(spot)
      set({ viewControl: { alpha: to.alpha, beta: nearestTurn(angles.beta, to.beta), animation: glide, animationDurationUpdate: GLIDE_MS, animationEasingUpdate: 'cubicInOut' } })
    },
    /** Turns the globe by so many degrees east and north. */
    turnBy(east, north) {
      set({ viewControl: { alpha: Math.max(-88, Math.min(88, angles.alpha + north)), beta: angles.beta + east } })
    },
    /** Whether the globe turns by itself. */
    setTurning: (on) => set({ viewControl: { autoRotate: Boolean(on) } }),
    /** The moment the globe is lit for. */
    setTime: (ms) => set({ light: { main: { time: new Date(ms) } } }),
    resize() {
      if (!gone) chart.resize()
      onMove?.()
    },
    destroy() {
      gone = true
      chart.dispose()
      map.free()
    },
  }
}
