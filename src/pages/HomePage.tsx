import { Link } from 'react-router-dom'
import { LiveAlert, LiveStatus } from '../components/LiveMessage'
import { PageMeta } from '../components/PageMeta'
import { DEFAULT_DESCRIPTION } from '../lib/site'
import { townLabel } from '../lib/towns'
import { useLiveTowns } from '../lib/useLiveTowns'

export function HomePage() {
  const { towns, loading, error } = useLiveTowns()

  return (
    <section className="page">
      <PageMeta title="aroundd" description={DEFAULT_DESCRIPTION} path="/" />
      <h1>Pick a town</h1>
      <p className="lead">What&apos;s happening, where to go, and how to find your people.</p>
      {loading ? <LiveStatus message="Loading towns…" /> : null}
      {error ? <LiveAlert message={error} /> : null}
      {!loading && !error && towns.length === 0 ? <p>No towns are live yet.</p> : null}
      <ul className="town-list">
        {towns.map((town) => (
          <li key={town.slug}>
            <Link to={`/${town.slug}`}>{townLabel(town)}</Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
