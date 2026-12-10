import { useEffect, useImperativeHandle, useRef } from 'react'
import { drawEarth, isLand, randomLandSpot } from './earth.js'
import { fromMap, toMap } from './geometry.js'

// Where the browser cannot draw the globe (no WebGL), the same map lies flat: a click on it picks
// the spot just the same. It takes the same instructions as the globe (see GlobeStage.jsx).

export default function FlatStage({ ref, pin, label, onPick, onTouch, onReady }) {
  const frame = useRef(null)
  const latest = useRef({ onPick, onTouch })

  useEffect(() => {
    latest.current = { onPick, onTouch }
  })

  useEffect(() => {
    const map = drawEarth(2048)
    map.className = 'globe-flat-map'
    frame.current.prepend(map)
    onReady?.()
    return () => map.remove()
    // drawn once
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  useImperativeHandle(ref, () => ({
    random() {
      latest.current.onTouch?.()
      latest.current.onPick?.(randomLandSpot(), true)
    },
  }))

  const onClick = (event) => {
    const box = frame.current.getBoundingClientRect()
    const spot = fromMap(event.clientX - box.left, event.clientY - box.top, box.width)
    onTouch?.()
    onPick?.(spot, isLand(spot.lon, spot.lat))
  }

  const at = pin ? toMap(pin.lon, pin.lat, 100) : null
  return (
    <div ref={frame} className="globe-box flat" onClick={onClick}>
      {at && (
        <span className={at[0] > 62 ? 'globe-pin flip' : 'globe-pin'} style={{ left: `${at[0]}%`, top: `${at[1] * 2}%` }} aria-hidden="true">
          <span className="globe-pin-dot" />
          {label && <span className="globe-pin-label num">{label}</span>}
        </span>
      )}
    </div>
  )
}
