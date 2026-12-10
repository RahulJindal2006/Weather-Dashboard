import { useEffect, useState } from 'react'

/** The current time in Unix milliseconds, refreshed every `everyMs`, so clocks and the sun keep moving. */
export function useNow(everyMs = 30000) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const tick = () => setNow(Date.now())
    const timer = setInterval(tick, everyMs)
    document.addEventListener('visibilitychange', tick) // catch up at once when the tab is looked at again
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [everyMs])
  return now
}
