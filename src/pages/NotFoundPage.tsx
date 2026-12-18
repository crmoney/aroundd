import { Link } from 'react-router-dom'
import { PageMeta } from '../components/PageMeta'

export function NotFoundPage() {
  return (
    <section className="page">
      <PageMeta
        title="Page not found | aroundd"
        description="That page is not on aroundd."
        noIndex
      />
      <h1>Page not found</h1>
      <p className="lead">That page is not here.</p>
      <Link to="/" className="button">
        Go home
      </Link>
    </section>
  )
}
