// Runs the API on your own computer or on a host that keeps a server running:
//   npm run dev      the API with reload, and the page through Vite
//   npm start        the API, and the built page if `npm run build` has been run
// On Vercel this file is not used: api/index.js hands the same app to the platform.
import 'dotenv/config'
import { readConfig } from './config.js'
import { createApp } from './app.js'

const config = readConfig()
const app = createApp({ config })

app.listen(config.port, () => {
  console.log(`Weather API on http://localhost:${config.port}`)
  if (!config.openWeather.key) console.log('  OPENWEATHER_API_KEY is not set: weather requests will be refused. See env.example.')
  if (config.placesStore === 'mongo' && !config.mongo.uri) console.log('  MONGODB_URI is not set: saving places is switched off. See env.example.')
  if (config.sample) console.log('  Using a stand-in for OpenWeather: the numbers are samples, not real weather.')
})
