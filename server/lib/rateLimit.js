import { HttpError } from './errors.js'

// Counts requests per visitor in fixed windows and refuses the ones over the limit. It is kept in memory,
// so on a host that runs several copies of the server each copy counts separately: this is a brake on
// a runaway page or script, not a security boundary.
export function rateLimit({ windowMs, max, now = Date.now }) {
  const counts = new Map() // visitor -> { start, count }

  return function limit(req, res, next) {
    const who = visitor(req)
    const at = now()
    let entry = counts.get(who)
    if (!entry || at - entry.start >= windowMs) {
      entry = { start: at, count: 0 }
      counts.set(who, entry)
      if (counts.size > 5000) for (const [key, value] of counts) if (at - value.start >= windowMs) counts.delete(key)
    }
    entry.count += 1
    if (entry.count > max) {
      res.set('Retry-After', String(Math.max(1, Math.ceil((entry.start + windowMs - at) / 1000))))
      return next(new HttpError(429, 'slow_down', 'Too many requests. Wait a moment and try again.'))
    }
    next()
  }
}

/** The address the request came from. Behind a host's proxy that is the first address in X-Forwarded-For. */
export function visitor(req) {
  const forwarded = req.headers['x-forwarded-for']
  const first = (Array.isArray(forwarded) ? forwarded[0] : forwarded || '').split(',')[0].trim()
  return first || req.socket?.remoteAddress || 'unknown'
}
