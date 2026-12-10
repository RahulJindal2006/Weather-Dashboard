import { useMemo } from 'react'
import { HORIZON, startOfLocalDay, sunDay, sunElevation, sunPath } from '../../shared/sun.js'

/** Today's sun at a place: its path, its rising and setting, where it is now. */
export function useSunToday({ lat, lon, utcOffset, now }) {
  const dayStart = startOfLocalDay(now, utcOffset)
  const path = useMemo(() => sunPath(dayStart, lat, lon, 10), [dayStart, lat, lon])
  const day = useMemo(() => sunDay(dayStart, lat, lon), [dayStart, lat, lon])
  const elevation = sunElevation(now, lat, lon)
  return { dayStart, path, day, elevation, up: elevation >= HORIZON }
}
