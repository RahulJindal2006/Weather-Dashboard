import { useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { subsolarPoint } from '../../shared/sun.js'
import { isLand, randomLandSpot } from './earth.js'
import { createGlobe } from './stage.js'

// The globe on the page: the drawing (stage.js), the marks laid over it (the pin, the sun), and the
// hands that work it: a drag turns it, a click or a tap picks the spot under it, the arrow keys turn it
// and Enter picks its centre.

const TAP_PX = 6 // a press that moves further than this is a drag
const TAP_MS = 700
const STEP = 10 // degrees for one press of an arrow key
const LIGHT_MS = 5 * 60000 // the sun moves a degree and a quarter in this long: often enough to relight

/**
 * `pin` is the picked spot (`{ lon, lat }` or null) and `label` what to write beside it. `turning` is
 * whether the globe turns by itself; `still` is "reduce motion". `now` is the page's clock. `onPick`
 * hears `({ lon, lat }, land)`; `onTouch` hears the first time a hand is put to the globe; `onFail`
 * hears that the browser could not draw it. The parent may call `random()` through `ref`.
 */
export default function GlobeStage({ ref, lookAt, pin, label, turning, still, now, onPick, onTouch, onReady, onFail }) {
  const box = useRef(null)
  const canvas = useRef(null)
  const pinMark = useRef(null)
  const sunMark = useRef(null)
  const globe = useRef(null)
  const state = useRef({ pin, now, onPick, onTouch })
  const [seen, setSeen] = useState(false)

  useEffect(() => {
    state.current = { pin, now, onPick, onTouch }
  })

  // puts the marks where their places are on the picture now
  const place = useCallback(() => {
    const stage = globe.current
    if (!stage) return
    const put = (mark, spot) => {
      if (!mark) return
      const at = spot ? stage.where(spot) : null
      mark.hidden = !at
      if (!at) return
      mark.style.transform = `translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px)`
      mark.classList.toggle('flip', at.x > canvas.current.clientWidth * 0.62)
    }
    put(pinMark.current, state.current.pin)
    put(sunMark.current, subsolarPoint(state.current.now))
  }, [])

  const [made, setMade] = useState(false)
  useEffect(() => {
    let stage = null
    let left = false
    createGlobe(canvas.current, { lookAt, turning: false, time: state.current.now, onMove: place }).then(
      (globeMade) => {
        if (left) return globeMade.destroy()
        stage = globeMade
        globe.current = stage
        sized.observe(canvas.current)
        setMade(true)
        place()
        onReady?.()
      },
      () => left || onFail?.(),
    )
    const frame = box.current
    const sized = new ResizeObserver(() => stage?.resize())
    const watched = new IntersectionObserver(([entry]) => setSeen(entry.isIntersecting))
    watched.observe(frame)
    // The wheel scrolls the page: it never reaches the globe, which would swallow it.
    const pass = (event) => event.stopPropagation()
    for (const type of ['wheel', 'mousewheel', 'DOMMouseScroll']) frame.addEventListener(type, pass, { capture: true, passive: true })
    // A finger: moved up or down it scrolls the page, moved sideways it turns the globe. Which it is, is
    // settled by its first few pixels; a finger that is scrolling never reaches the globe, which would
    // stop the scroll.
    let finger = null
    const fingerDown = (event) => {
      const first = event.touches[0]
      finger = event.touches.length === 1 ? { x: first.clientX, y: first.clientY, does: '' } : null
    }
    const fingerMove = (event) => {
      if (!event.cancelable) return event.stopPropagation() // the browser has already begun to scroll
      if (!finger) return undefined
      if (!finger.does) {
        const across = event.touches[0].clientX - finger.x
        const down = event.touches[0].clientY - finger.y
        if (Math.hypot(across, down) < TAP_PX) return event.stopPropagation()
        finger.does = Math.abs(down) > Math.abs(across) ? 'scroll' : 'turn'
      }
      if (finger.does === 'scroll') event.stopPropagation()
      return undefined
    }
    frame.addEventListener('touchstart', fingerDown, { capture: true, passive: true })
    frame.addEventListener('touchmove', fingerMove, { capture: true, passive: true })
    return () => {
      left = true
      sized.disconnect()
      watched.disconnect()
      for (const type of ['wheel', 'mousewheel', 'DOMMouseScroll']) frame.removeEventListener(type, pass, { capture: true })
      frame.removeEventListener('touchstart', fingerDown, { capture: true })
      frame.removeEventListener('touchmove', fingerMove, { capture: true })
      globe.current = null
      stage?.destroy()
    }
    // made once: what it is given later reaches it through the effects below
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // it turns by itself only while it can be seen
  useEffect(() => {
    globe.current?.setTurning(turning && seen && !still)
  }, [turning, seen, still, made])

  // the picked spot comes to the middle
  const spotKey = pin ? `${pin.lon},${pin.lat}` : ''
  useEffect(() => {
    if (pin) globe.current?.look(pin, !still)
    place()
  }, [spotKey, still, made]) // eslint-disable-line react-hooks/exhaustive-deps -- the spot is named by its key

  // the lit half follows the sun
  const lit = Math.floor(now / LIGHT_MS)
  useEffect(() => {
    globe.current?.setTime(lit * LIGHT_MS)
    place()
  }, [lit, place, made])

  useEffect(() => {
    place()
  }, [label, place])

  const choose = (spot) => state.current.onPick?.(spot, isLand(spot.lon, spot.lat))

  useImperativeHandle(ref, () => ({
    random() {
      state.current.onTouch?.()
      const spot = randomLandSpot()
      state.current.onPick?.(spot, true)
    },
  }))

  // a click or a tap: a press that neither moved nor lingered
  const press = useRef(null)
  const onPointerDown = (event) => {
    state.current.onTouch?.()
    press.current = event.isPrimary && event.button === 0 ? { id: event.pointerId, x: event.clientX, y: event.clientY, at: performance.now() } : null
  }
  const onPointerUp = (event) => {
    const began = press.current
    press.current = null
    if (!began || began.id !== event.pointerId || !globe.current) return
    if (Math.hypot(event.clientX - began.x, event.clientY - began.y) > TAP_PX || performance.now() - began.at > TAP_MS) return
    const frame = canvas.current.getBoundingClientRect()
    const spot = globe.current.spotAt(event.clientX - frame.left, event.clientY - frame.top)
    if (spot) choose(spot)
  }

  const onKeyDown = (event) => {
    const stage = globe.current
    if (!stage || event.altKey || event.ctrlKey || event.metaKey) return
    const by = event.shiftKey ? STEP * 3 : STEP
    const turns = { ArrowLeft: [-by, 0], ArrowRight: [by, 0], ArrowUp: [0, by], ArrowDown: [0, -by] }
    if (turns[event.key]) {
      event.preventDefault()
      state.current.onTouch?.()
      stage.turnBy(...turns[event.key])
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      state.current.onTouch?.()
      choose(stage.centre())
    }
  }

  return (
    <div
      ref={box}
      className="globe-box"
      tabIndex={0}
      role="group"
      aria-label="The globe. Drag to turn it and click a spot to read its weather. With a keyboard: the arrow keys turn it, and Enter reads the weather at its centre."
      onKeyDown={onKeyDown}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onPointerCancel={() => (press.current = null)}
    >
      <div ref={canvas} className={made ? 'globe-canvas on' : 'globe-canvas'} />
      <span className="globe-centre" aria-hidden="true" />
      {/* where the sun is straight overhead at this moment */}
      <span ref={sunMark} className="globe-sun" hidden aria-hidden="true">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true" focusable="false">
          <circle cx="12" cy="12" r="4" fill="currentColor" />
          <path d="M12 3.2v1.9M12 18.9v1.9M3.2 12h1.9M18.9 12h1.9M5.78 5.78l1.34 1.34M16.88 16.88l1.34 1.34M5.78 18.22l1.34-1.34M16.88 7.12l1.34-1.34" />
        </svg>
      </span>
      <span ref={pinMark} className="globe-pin" hidden aria-hidden="true">
        <span className="globe-pin-dot" />
        {label && <span className="globe-pin-label num">{label}</span>}
      </span>
    </div>
  )
}
