import { useLayoutEffect, useRef } from 'react'

/**
 * For a row of choices with one marker that slides to the chosen one. Put `row` on the row and `ink`
 * on its `.slide-ink`; the chosen child carries `data-on="true"`. The marker is placed the first time
 * and slides after that (base.css), and follows the row when its size changes. `key` is anything that
 * changes when the choice or the row's contents do.
 */
export function useSlideInk(key) {
  const row = useRef(null)
  const ink = useRef(null)
  const placed = useRef(false)

  useLayoutEffect(() => {
    const line = row.current
    const mark = ink.current
    if (!line || !mark) return undefined
    const place = () => {
      const on = line.querySelector('[data-on="true"]')
      if (!on) {
        mark.style.opacity = '0'
        placed.current = false
        return
      }
      const a = on.getBoundingClientRect()
      const b = line.getBoundingClientRect()
      mark.classList.toggle('fresh', !placed.current)
      mark.style.setProperty('--x', (a.left - b.left + line.scrollLeft).toFixed(1))
      mark.style.setProperty('--w', a.width.toFixed(1))
      mark.style.opacity = '1'
      placed.current = true
    }
    place()
    const observer = new ResizeObserver(place)
    observer.observe(line)
    document.fonts?.ready.then(place)
    return () => observer.disconnect()
  }, [key])

  return { row, ink }
}
