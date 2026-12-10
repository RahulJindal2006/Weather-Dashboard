import { FRAGMENT, VERTEX } from './shader.js'

// Runs the sky shader on a canvas. Give it what the sky should look like with `set()`; it eases from
// what is on screen to that, so one place's weather turns into the next's.
// It is careful with the machine it runs on. It draws about one picture pixel for each CSS pixel and
// never more than MAX_PIXELS, twenty times a second (thirty while rain or snow is falling), and not at
// all while the tab is hidden. Before the first frame it times a few small trial frames to learn what
// one pixel costs here: a slower graphics card gets a smaller picture, and a browser drawing in
// software gets a small still one. And if frames still arrive late, the picture is made smaller, and
// in the end held still, rather than let the page stutter.

// Every value the shader takes, with how many numbers it holds.
const UNIFORMS = { top: 3, low: 3, hazeCol: 3, glowCol: 3, glow: 1, core: 1, warm: 1, sun: 2, cover: 1, cloudLit: 3, cloudShade: 3, wind: 2, rain: 1, snow: 1, fog: 1, stars: 1, calm: 1, calmTop: 1, capL: 1, capR: 1, lift: 1, seed: 1 }
const SNAP = ['calmTop', 'capL', 'capR', 'lift', 'seed'] // these change at once; the rest ease
const EASED = Object.keys(UNIFORMS).filter((name) => !SNAP.includes(name))
const SETTLE = 0.42 // seconds for a change to mostly arrive
const MAX_PIXELS = 900000
const MIN_PIXELS = 220000 // below this a moving sky is not worth its blur: it is held still instead
const TRIAL_SMALL = 48 // the trial frames: a small one and a large one, pixels each way.
const TRIAL_LARGE = 192 // What the large costs beyond the small is the cost of its extra pixels.
const TRIAL_RUNS = 3
const FRAME_MS = 16 // the most a moving frame may cost
const STILL_MS = 80 // the most a still frame may cost on a machine too slow for a moving one
const SLOW_GAP_MS = 400 // and such frames are at least this far apart

// What the trial frame draws: a sky with everything in it.
const TRIAL_LOOK = { top: [0.1, 0.25, 0.6], low: [0.2, 0.44, 0.8], hazeCol: [0.5, 0.7, 0.9], glowCol: [1, 0.96, 0.86], glow: 0.3, core: 1, warm: 0.2, sun: [140, 60], cover: 0.7, cloudLit: [0.86, 0.93, 1], cloudShade: [0.3, 0.4, 0.5], wind: [0.01, 0], rain: 0.5, snow: 0.5, fog: 0.5, stars: 0.5, calm: 0.5, calmTop: 30, capL: 0.17, capR: 0.27, lift: 1, seed: 1 }

const isList = Array.isArray

function compile(gl, type, source) {
  const shader = gl.createShader(type)
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) || 'shader did not compile')
  return shader
}

/**
 * Starts the sky on `canvas`. Returns `{ set, resize, pause, hold, destroy, info }`, or null when the browser
 * cannot draw it (the page then keeps its plain sky behind). `still` holds it to one frame per change;
 * `onHeld` is called if the sky decides for itself to hold still, because this machine is too slow.
 */
export function createSky(canvas, { still: asked = false, onFirstFrame, onHeld } = {}) {
  let gl = null
  try {
    gl = canvas.getContext('webgl', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'low-power', preserveDrawingBuffer: false })
  } catch {
    gl = null
  }
  if (!gl) return null

  let program
  try {
    program = gl.createProgram()
    gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, VERTEX))
    gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, FRAGMENT))
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) || 'program did not link')
  } catch {
    return null
  }
  gl.useProgram(program)

  const buffer = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW) // one triangle over the whole picture
  const at = gl.getAttribLocation(program, 'a_pos')
  gl.enableVertexAttribArray(at)
  gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0)

  const where = Object.fromEntries(['res', 'scale', 'time', 'drift', ...Object.keys(UNIFORMS)].map((name) => [name, gl.getUniformLocation(program, `u_${name}`)]))

  let target = null // what the sky should become
  let shown = null // what is on screen now
  let scale = 1 // picture pixels per CSS pixel
  let paused = false
  let held = false // nothing is drawn while held (see `hold`)
  let unsized = false // the canvas changed size while held
  let frame = 0
  let timer = 0
  let last = 0
  let clock = 0 // the shader's own time: it stops while paused
  const drift = [0, 0] // how far the wind has carried the cloud so far
  let dead = false
  let drawn = false
  let lost = false

  function upload(look, width, height, pixelScale) {
    gl.uniform2f(where.res, width, height)
    gl.uniform1f(where.scale, pixelScale)
    gl.uniform1f(where.time, clock)
    gl.uniform2f(where.drift, drift[0], drift[1])
    for (const [name, size] of Object.entries(UNIFORMS)) {
      const value = look[name]
      if (name === 'sun') gl.uniform2f(where.sun, value[0] * pixelScale, value[1] * pixelScale)
      else if (size === 1) gl.uniform1f(where[name], value)
      else if (size === 2) gl.uniform2fv(where[name], value)
      else gl.uniform3fv(where[name], value)
    }
  }

  // The trial: frames drawn and read back, so that they are really finished, and timed. The large one
  // costs more than the small one only by its extra pixels, which gives the cost of a pixel here.
  const pixel = new Uint8Array(4)
  const trial = (size) => {
    gl.viewport(0, 0, size, size)
    upload(TRIAL_LOOK, size, size, 1)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
  }
  const timed = (size) => {
    const began = performance.now()
    for (let i = 0; i < TRIAL_RUNS; i += 1) trial(size)
    return performance.now() - began
  }
  canvas.width = Math.max(canvas.width, TRIAL_LARGE)
  canvas.height = Math.max(canvas.height, TRIAL_LARGE)
  trial(TRIAL_SMALL) // the first frame pays for setting up; it is not timed
  const pixelMs = Math.max(0, timed(TRIAL_LARGE) - timed(TRIAL_SMALL)) / (TRIAL_RUNS * (TRIAL_LARGE ** 2 - TRIAL_SMALL ** 2))
  const affordable = pixelMs > 0 ? FRAME_MS / pixelMs : Infinity // pixels a moving frame can have
  const slow = affordable < MIN_PIXELS
  let still = asked || slow
  let maxPixels = slow ? Math.max(60000, Math.min(300000, STILL_MS / pixelMs)) : Math.min(MAX_PIXELS, affordable)

  const onLost = (event) => {
    event.preventDefault()
    lost = true
  }
  canvas.addEventListener('webglcontextlost', onLost)

  function resize() {
    if (held) {
      unsized = true // sized again, and drawn in the same breath, when it is let go
      return
    }
    const box = canvas.getBoundingClientRect()
    if (box.width < 2 || box.height < 2) return
    const wanted = Math.min(window.devicePixelRatio || 1, 1.5)
    scale = Math.min(wanted, Math.sqrt(maxPixels / (box.width * box.height)))
    const width = Math.max(2, Math.round(box.width * scale))
    const height = Math.max(2, Math.round(box.height * scale))
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width
      canvas.height = height
    }
    if (still || paused) requestDraw()
  }

  /** Moves what is shown toward the target. Returns true while there is still some way to go. */
  function ease(dt) {
    const k = still ? 1 : 1 - Math.exp(-dt / SETTLE)
    let moving = false
    for (const name of EASED) {
      const from = shown[name]
      const to = target[name]
      if (isList(to)) {
        shown[name] = to.map((value, i) => {
          const next = from[i] + (value - from[i]) * k
          if (Math.abs(value - next) > 0.0015 * Math.max(1, Math.abs(value))) moving = true
          return next
        })
      } else {
        const next = from + (to - from) * k
        if (Math.abs(to - next) > 0.0015) moving = true
        shown[name] = next
      }
    }
    for (const name of SNAP) shown[name] = target[name]
    return moving
  }

  // Keeping pace: when frames keep arriving late, the picture is made smaller; when it cannot be made
  // smaller, it is held still.
  let late = 0
  let counted = 0
  function keepPace(gap, wanted) {
    counted += 1
    if (gap > wanted * 1.7) late += 1
    if (counted < 10) return
    if (late >= 6) {
      if (maxPixels > MIN_PIXELS) {
        maxPixels = Math.max(MIN_PIXELS, maxPixels * 0.55)
        resize()
      } else {
        still = true
        onHeld?.()
      }
    }
    late = 0
    counted = 0
  }

  function draw(now) {
    frame = 0
    if (dead || lost || !target || held) return
    const wanted = shown.rain > 0.02 || shown.snow > 0.02 ? 1000 / 30 : 1000 / 20
    const running = !still && !paused
    if (running && last && now - last < wanted - 3) {
      frame = requestAnimationFrame(draw)
      return
    }
    const gap = last ? now - last : 0
    const dt = Math.min(0.1, gap / 1000)
    if (running && gap && gap < 1000) keepPace(gap, wanted)
    last = now
    if (running) {
      clock += dt
      drift[0] += shown.wind[0] * dt
      drift[1] += shown.wind[1] * dt
    }
    const moving = ease(dt || 1 / 30)
    gl.viewport(0, 0, canvas.width, canvas.height)
    upload(shown, canvas.width, canvas.height, scale)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    if (!drawn) {
      drawn = true
      onFirstFrame?.()
    }
    // A moving sky keeps drawing; a still or paused one only until the last change has settled.
    if (!still && (!paused || moving)) frame = requestAnimationFrame(draw)
  }

  // On a slow machine frames are spaced out, however often the sky is told to change.
  function requestDraw() {
    if (frame || timer || dead || held) return
    const wait = slow && last ? SLOW_GAP_MS - (performance.now() - last) : 0
    if (wait > 0) {
      timer = setTimeout(() => {
        timer = 0
        frame = requestAnimationFrame(draw)
      }, wait)
    } else frame = requestAnimationFrame(draw)
  }

  // A hidden tab draws nothing; time does not jump when it comes back.
  const onVisible = () => {
    if (!slow) last = 0
    if (document.visibilityState === 'visible') requestDraw()
  }
  document.addEventListener('visibilitychange', onVisible)

  return {
    /** What the sky should look like. The first call is shown at once; later ones are eased to. */
    set(next) {
      if (!next) return
      target = next
      if (!shown) shown = Object.fromEntries(Object.keys(UNIFORMS).map((name) => [name, isList(next[name]) ? [...next[name]] : next[name]]))
      requestDraw()
    },
    resize,
    pause(value) {
      paused = value
      if (!slow) last = 0
      requestDraw()
    },
    /**
     * Held, the sky draws nothing at all, whatever it is told: for a page that is loaded but not in front
     * of anyone. Let go, it carries on from the picture it had, and time does not jump.
     */
    hold(value) {
      if (held === Boolean(value)) return
      held = Boolean(value)
      if (held) return
      if (!slow) last = 0
      if (!unsized) return requestDraw()
      // the canvas changed size while held: size it and draw it now, so no empty frame is ever seen
      unsized = false
      resize()
      if (frame) cancelAnimationFrame(frame)
      if (timer) clearTimeout(timer)
      timer = 0
      draw(performance.now())
    },
    destroy() {
      dead = true
      if (frame) cancelAnimationFrame(frame)
      if (timer) clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisible)
      canvas.removeEventListener('webglcontextlost', onLost)
      // The context itself is left alone: the same canvas may be given a new sky straight away.
      gl.deleteProgram(program)
      gl.deleteBuffer(buffer)
    },
    /** How it is running here: for the page's "pause" button (a still sky needs none) and for checks. */
    get info() {
      return { still, slow, pixelMs, scale, width: canvas.width, height: canvas.height }
    },
  }
}
