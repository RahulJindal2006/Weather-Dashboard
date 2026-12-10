// Vercel turns each file in /api into a function. This is the only one: vercel.json sends every
// /api/* request here, and the Express app routes it. The keys come from the project's
// environment variables (OPENWEATHER_API_KEY, MONGODB_URI).
import { createApp } from '../server/app.js'

export default createApp()
