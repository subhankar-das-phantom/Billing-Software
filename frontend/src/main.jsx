import { StrictMode } from 'react'
import { createRoot, hydrateRoot } from 'react-dom/client'
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClient } from './lib/queryClient'
import './index.css'
import App from './App.jsx'

// Recover once if a lazy chunk fails to load after a new deployment
window.addEventListener('vite:preloadError', (event) => {
  try {
    const key = 'vite_preload_reload_ts'
    const lastReload = Number(sessionStorage.getItem(key) || '0')
    if (Date.now() - lastReload > 30000) {
      sessionStorage.setItem(key, String(Date.now()))
      event.preventDefault()
      window.location.reload()
    }
  } catch {
    // Ignore storage errors
  }
})

// Register minimal safe Service Worker only in production outside prerender/webdriver
if (
  import.meta.env.PROD &&
  typeof navigator !== 'undefined' &&
  'serviceWorker' in navigator &&
  !navigator.webdriver
) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {
      // Non-blocking: app works normally if SW registration fails
    })
  })
}

const container = document.getElementById('root')
const hasPrerenderedContent = container && container.hasChildNodes() && !container.querySelector('#prerender')

const appElement = (
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </StrictMode>
)

if (hasPrerenderedContent) {
  hydrateRoot(container, appElement)
} else if (container) {
  createRoot(container).render(appElement)
}
