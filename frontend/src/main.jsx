import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { initAntiInspect } from './controllers/antiInspect'

// Off on the dev server, so the app works in editor preview panels. The built site keeps it.
if (!import.meta.env.DEV) initAntiInspect()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
