import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HelmetProvider } from 'react-helmet-async'
import { BrowserRouter } from 'react-router-dom'
import App from './App.tsx'
import { ErrorFallback } from './components/ErrorFallback.tsx'
import { AuthProvider } from './components/AuthProvider'
import { initChunkLoadRecovery } from './lib/chunkLoadRecovery.ts'
import { initSentry, Sentry } from './lib/sentry.ts'
import './index.css'

initSentry()
initChunkLoadRecovery()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <HelmetProvider>
      <BrowserRouter>
        <AuthProvider>
          <Sentry.ErrorBoundary
            fallback={({ error }) => <ErrorFallback error={error} />}
          >
            <App />
          </Sentry.ErrorBoundary>
        </AuthProvider>
      </BrowserRouter>
    </HelmetProvider>
  </StrictMode>,
)
