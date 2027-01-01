import './languagePreference.js'
import './shortcutRouter.js'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import 'katex/dist/katex.min.css'
import './Formula.css'
import App from './App.jsx'
import AccountApp from './AccountApp.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    {import.meta.env.MODE === 'server' ? <AccountApp /> : <App />}
  </StrictMode>,
)
