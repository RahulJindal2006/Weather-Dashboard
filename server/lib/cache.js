// A small in-memory cache: values expire after a set time, the least recently used entry is dropped
// when it is full, and two callers asking for the same missing key share one load.
//
// It keeps the number of calls to OpenWeather down (the free plan allows 60 a minute). On a serverless
// host the memory lasts as long as the instance does, which is still most requests.
export function createCache({ max = 500, now = Date.now } = {}) {
  const store = new Map() // key -> { value, expires }, in order of last use
  const loading = new Map() // key -> promise of the value being loaded

  function read(key) {
    const hit = store.get(key)
    if (!hit) return undefined
    if (hit.expires <= now()) {
      store.delete(key)
      return undefined
    }
    store.delete(key) // move to the end: most recently used
    store.set(key, hit)
    return hit.value
  }

  function write(key, value, ttlMs) {
    store.delete(key)
    store.set(key, { value, expires: now() + ttlMs })
    while (store.size > max) store.delete(store.keys().next().value)
  }

  return {
    /** The cached value for `key`, or the result of `load()`, kept for `ttlMs`. A failed load is not kept. */
    async get(key, ttlMs, load) {
      const hit = read(key)
      if (hit !== undefined) return hit
      if (loading.has(key)) return loading.get(key)
      const pending = (async () => {
        try {
          const value = await load()
          if (value !== undefined) write(key, value, ttlMs)
          return value
        } finally {
          loading.delete(key)
        }
      })()
      loading.set(key, pending)
      return pending
    },
    peek: read,
    set: write,
    clear() {
      store.clear()
      loading.clear()
    },
    get size() {
      return store.size
    },
  }
}
