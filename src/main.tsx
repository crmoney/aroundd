import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HelmetProvider } from 'react-helmet-async'
import { BrowserRouter } from 'react-router-dom'
import App from './App.tsx'
import { ErrorFallback } from './components/ErrorFallback.tsx'
import { AuthProvider } from './lib/auth.tsx'
import { initChunkLoadRecovery } from './lib/chunkLoadRecovery.ts'
import { initSentry, Sentry } from './lib/sentry.ts'
import '@fontsource-variable/fraunces'
import '@fontsource-variable/fraunces/wght-italic.css'
import '@fontsource/instrument-sans/400.css'
import '@fontsource/instrument-sans/500.css'
import '@fontsource/instrument-sans/600.css'
import '@fontsource/ibm-plex-mono/500.css'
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
