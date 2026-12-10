import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/host-grotesk/wght.css'
import './styles/tokens.css'
import './styles/base.css'
import './styles/hero.css'
import './styles/page.css'
import './styles/globe.css'
import App from './App.jsx'
import Crash from './components/Crash.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <Crash>
      <App />
    </Crash>
  </StrictMode>,
)
