import { Link } from 'react-router-dom'

export function NotFoundPage() {
  return (
    <section className="page not-found-page">
      <img src="/attyc logo.png" alt="" className="not-found-logo" />
      <p className="not-found-brand">Attyc</p>
      <h1>Page not found</h1>
      <p className="lead">
        We couldn&apos;t find that page. Head back to browse independent bookstores and record shops.
      </p>
      <div className="not-found-actions">
        <Link to="/" className="button">
          Go home
        </Link>
        <Link to="/shops" className="button button-secondary">
          Explore shops
        </Link>
      </div>
    </section>
  )
}
