import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { getUiLanguage, setUiLanguage } from './lib/i18n.js'
import App from './App.jsx'
import ErrorBoundary from './components/common/ErrorBoundary.jsx'
import { UpdateBanner } from './components/update/UpdateUI.jsx'

setUiLanguage(getUiLanguage())

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
      <UpdateBanner />
    </ErrorBoundary>
  </StrictMode>,
)
