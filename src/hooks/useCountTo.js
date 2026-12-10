import { useEffect, useRef, useState } from 'react'

const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * A whole number that runs to its new value instead of jumping, so a change of place or of units can
 * be followed by eye. Given `from`, it also runs up from there the first time it is shown (over
 * `firstMs`). With "reduce motion" set, or when there is no number, it just changes.
 */
export function useCountTo(target, { ms = 550, from = null, firstMs = 1000 } = {}) {
  const [shown, setShown] = useState(() => (from !== null && target !== null && !still() ? from : target))
  const at = useRef(shown)
  const first = useRef(true)

  useEffect(() => {
    const start = at.current
    const duration = first.current ? firstMs : ms
    first.current = false
    if (start === target) return undefined
    const instant = start === null || target === null || still()
    const began = performance.now()
    let frame = requestAnimationFrame(function step(time) {
      const progress = instant ? 1 : Math.min(1, (time - began) / duration)
      const value = progress === 1 ? target : Math.round(start + (target - start) * (1 - (1 - progress) ** 3))
      at.current = value
      setShown(value)
      if (progress < 1) frame = requestAnimationFrame(step)
    })
    return () => cancelAnimationFrame(frame)
  }, [target, ms, firstMs])

  return shown
}
