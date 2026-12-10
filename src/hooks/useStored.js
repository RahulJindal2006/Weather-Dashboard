import { useCallback, useState } from 'react'
import { read, write } from '../lib/storage.js'

/** State that is also kept in this browser, so it is still there on the next visit. */
export function useStored(key, initial) {
  const [value, setValue] = useState(() => read(key, typeof initial === 'function' ? initial() : initial))
  const set = useCallback(
    (next) => {
      setValue((current) => {
        const resolved = typeof next === 'function' ? next(current) : next
        write(key, resolved)
        return resolved
      })
    },
    [key],
  )
  return [value, set]
}
