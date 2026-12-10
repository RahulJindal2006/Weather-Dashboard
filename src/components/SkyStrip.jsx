import { useEffect, useRef } from 'react'
import { drawStrip } from '../sky/strip.js'

/** The ribbon of sky over the forecast (src/sky/strip.js), painted again when the forecast or its width changes. */
export default function SkyStrip({ points, lat, lon, t0, t1, left, width, height, marks }) {
  const canvas = useRef(null)
  const key = marks.join()
  useEffect(() => {
    drawStrip(canvas.current, { points, lat, lon, t0, t1, width, height, marks: key ? key.split(',').map(Number) : [] })
  }, [points, lat, lon, t0, t1, width, height, key])
  return <canvas ref={canvas} className="meteo-strip" style={{ left: `${left}px`, width: `${width}px`, height: `${height}px` }} />
}
