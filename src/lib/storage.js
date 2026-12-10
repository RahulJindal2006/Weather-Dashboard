// Small things remembered in this browser: the units, the last place, recent searches.
// Storage can be missing or refuse (private windows, blocked site data), so every read and write
// may fail quietly and the page carries on without it.

export function read(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key)
    return raw === null ? fallback : JSON.parse(raw)
  } catch {
    return fallback
  }
}

export function write(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // nothing to do: the page works without it
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
let remembered = null

function newId() {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const bytes = crypto.getRandomValues(new Uint8Array(16)) // older browsers, and pages not served over https
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

/**
 * The random id this browser sends with its saved places. It is made up here the first time it is
 * needed and says nothing about the person; clearing the site's data makes a new one.
 */
export function deviceId() {
  if (remembered) return remembered
  const stored = read('weather.device', null)
  remembered = typeof stored === 'string' && UUID.test(stored) ? stored : newId()
  if (stored !== remembered) write('weather.device', remembered)
  return remembered
}
