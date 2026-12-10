import { useEffect, useRef } from 'react'
import { createSky } from '../sky/renderer.js'

/**
 * The rendered sky behind the top of the page. `look` is what it should show (src/sky/look.js);
 * `still` holds it to one frame per change, `paused` stops its clock, and while `away` (the page is loaded
 * but not in front of anyone) it draws nothing at all. `onState` hears how it is going:
 * "moving", "still" (asked to be, or this machine is too slow for a moving one) or "none" (this
 * browser cannot draw it, and the plain sky painted in CSS stays in its place). `onDrawn` is called once
 * the first frame is on screen, or at once when there will be none.
 */
export default function SkyCanvas({ look, still, paused, away = false, onState, onDrawn }) {
  const canvas = useRef(null)
  const sky = useRef(null)
  const latest = useRef({ look, paused, away })

  useEffect(() => {
    latest.current.look = look
    sky.current?.set(look)
  }, [look])

  useEffect(() => {
    latest.current.paused = paused
    sky.current?.pause(paused)
  }, [paused])

  useEffect(() => {
    latest.current.away = away
    sky.current?.hold(away)
  }, [away])

  useEffect(() => {
    const element = canvas.current
    let made = null
    let observer = null
    // One frame's grace: the words are on screen before the shader is compiled and tried out.
    const start = requestAnimationFrame(() => {
      const first = () => {
        element.classList.add('on')
        onDrawn?.()
      }
      made = createSky(element, { still, onFirstFrame: first, onHeld: () => onState?.('still') })
      sky.current = made
      onState?.(!made ? 'none' : made.info.still ? 'still' : 'moving')
      if (!made) {
        onDrawn?.()
        return
      }
      made.resize()
      made.pause(latest.current.paused)
      made.set(latest.current.look)
      made.hold(latest.current.away)
      observer = new ResizeObserver(() => made.resize())
      observer.observe(element)
    })
    return () => {
      cancelAnimationFrame(start)
      observer?.disconnect()
      made?.destroy()
      sky.current = null
      element.classList.remove('on')
    }
  }, [still]) // eslint-disable-line react-hooks/exhaustive-deps -- `onState` and `onDrawn` are told once for each sky made

  return <canvas ref={canvas} className="hero-canvas" aria-hidden="true" />
}
