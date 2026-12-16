import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { Footer } from './Footer'
import { Navigation } from './Navigation'

type ErrorFallbackProps = {
  error: unknown
}

export function ErrorFallback({ error }: ErrorFallbackProps) {
  useEffect(() => {
    console.error(error)
  }, [error])

  return (
    <div className="app-layout">
      <Navigation />
      <main id="main-content" className="main-content">
        <section className="page error-fallback-page">
          <h1>Something went wrong</h1>
          <p className="lead">
            Try refreshing the page. If it keeps happening, let us know.
          </p>
          <div className="form-actions error-fallback-actions">
            <button
              type="button"
              className="button"
              onClick={() => window.location.reload()}
            >
              Refresh
            </button>
            <Link to="/" className="text-button">
              Go home
            </Link>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  )
}
