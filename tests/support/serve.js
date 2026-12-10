import { createApp } from '../../server/app.js'
import { readConfig } from '../../server/config.js'
import { createMemoryPlaces } from '../../server/stores/memoryPlaces.js'
import { air, current, forecast } from './fixtures.js'

/** A stand-in for the OpenWeather client that counts how often each call is made. */
export function fakeOpenWeather(overrides = {}) {
  const calls = { current: 0, forecast: 0, air: 0, direct: 0, zip: 0, reverse: 0 }
  const answers = {
    current: async () => current(),
    forecast: async () => forecast(),
    air: async () => air(),
    direct: async (q) => (q.toLowerCase().startsWith('tor') ? [{ name: 'Toronto', lat: 43.6534817, lon: -79.3839347, country: 'CA', state: 'Ontario' }] : []),
    zip: async () => null,
    reverse: async () => [{ name: 'Toronto', lat: 43.6534817, lon: -79.3839347, country: 'CA', state: 'Ontario' }],
    ...overrides,
  }
  const client = { calls }
  for (const name of Object.keys(calls)) {
    client[name] = (...args) => {
      calls[name] += 1
      return answers[name](...args)
    }
  }
  return client
}

export function fakeNominatim(found = []) {
  const client = { calls: 0, search: async () => ((client.calls += 1), found) }
  return client
}

/**
 * Runs the API on a free port with stand-ins for everything outside the process, and hands `run` a
 * function that calls it. The server is closed afterwards whatever happens.
 */
export async function withApi(parts, run) {
  const config = readConfig({ OPENWEATHER_API_KEY: 'test-key', PLACES_STORE: 'memory', ...(parts.env || {}) })
  const app = createApp({
    config,
    openWeather: parts.openWeather ?? fakeOpenWeather(),
    nominatim: parts.nominatim ?? fakeNominatim(),
    // `store: undefined` asks for the real MongoDB store, built from the settings
    store: 'store' in parts ? parts.store : createMemoryPlaces(),
    log: parts.log ?? (() => {}),
  })
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s))
  })
  const base = `http://127.0.0.1:${server.address().port}`
  const call = async (path, { method = 'GET', body, headers = {}, raw } = {}) => {
    const response = await fetch(base + path, {
      method,
      headers: { ...(body !== undefined || raw !== undefined ? { 'content-type': 'application/json' } : {}), ...headers },
      body: raw ?? (body !== undefined ? JSON.stringify(body) : undefined),
    })
    const text = await response.text()
    let json
    try {
      json = text ? JSON.parse(text) : null
    } catch {
      json = null
    }
    return { status: response.status, headers: response.headers, json, text }
  }
  try {
    return await run(call)
  } finally {
    await new Promise((resolve) => server.close(resolve))
  }
}

export const DEVICE = '3f2b8c1e-7a4d-4e9b-9c1a-5d6e7f8091a2'
export const OTHER_DEVICE = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d'
