import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './i18n'
import App from './App.jsx'
import { AppStateProvider } from './state/AppState.jsx'
import './styles/index.css'
import { initPwa, registerServiceWorker } from './lib/pwa'
import { hideSplash } from './lib/splash'

initPwa()
registerServiceWorker(import.meta.env.PROD)
setTimeout(() => hideSplash(), 8000)

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <AppStateProvider>
      <App />
    </AppStateProvider>
  </StrictMode>,
)