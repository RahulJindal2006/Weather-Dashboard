// `npm run sample`: the dashboard with made-up weather, no keys and no database.
// Starts a stand-in for OpenWeather, then the real API pointed at it, with saved places kept in memory.
// The page labels everything it shows as a sample.
import { createApp } from '../server/app.js'
import { readConfig } from '../server/config.js'
import { startStandIn } from './sample/standin.js'

const standInPort = Number(process.env.SAMPLE_PORT) || 4010
const fixed = process.env.SAMPLE_NOW ? Math.floor(new Date(process.env.SAMPLE_NOW).getTime() / 1000) : null

await startStandIn({ port: standInPort, clock: fixed ? () => fixed : undefined })

const config = readConfig({
  PORT: process.env.PORT,
  OPENWEATHER_API_KEY: 'sample',
  OPENWEATHER_BASE_URL: `http://127.0.0.1:${standInPort}`,
  NOMINATIM_BASE_URL: `http://127.0.0.1:${standInPort}`,
  PLACES_STORE: 'memory',
})

createApp({ config }).listen(config.port, () => {
  console.log(`Sample weather API on http://localhost:${config.port} (made-up weather, places kept in memory)`)
})
