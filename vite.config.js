import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// While developing, the page runs on Vite's port and the API on its own (4000 unless PORT says otherwise).
// Requests to /api are passed through, so the page calls the same addresses here as when deployed.
const api = `http://localhost:${process.env.PORT || 4000}`

export default defineConfig({
  plugins: [react()],
  server: { proxy: { '/api': api } },
  preview: { proxy: { '/api': api } },
})
