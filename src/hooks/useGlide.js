import { useEffect, useRef, useState } from 'react'

/**
 * A number that glides to `target` from `from` when `key` changes (and on first use), then follows
 * `target` exactly. It lets the sun travel along today's path to where it is now when a place opens.
 * With "reduce motion" set, or while `quiet`, it does not glide.
 */
export function useGlide(target, from, key, ms = 1100, quiet = false) {
  const [progress, setProgress] = useState(() => (quiet || window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 0))
  const start = useRef(from)

  useEffect(() => {
    if (quiet || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setProgress(1)
      return undefined
    }
    start.current = from
    setProgress(0)
    const began = performance.now()
    let frame = requestAnimationFrame(function step(time) {
      const t = Math.min(1, (time - began) / ms)
      setProgress(1 - (1 - t) ** 3)
      if (t < 1) frame = requestAnimationFrame(step)
    })
    return () => cancelAnimationFrame(frame)
    // The glide restarts only when the key changes; `from` is read at that moment.
  }, [key, ms, quiet]) // eslint-disable-line react-hooks/exhaustive-deps

  return progress >= 1 ? target : start.current + (target - start.current) * progress
}
