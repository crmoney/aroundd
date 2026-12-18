import { Link } from 'react-router-dom'
import { PageMeta } from '../components/PageMeta'
import { DEFAULT_DESCRIPTION } from '../lib/site'
import { TOWNS } from '../lib/towns'

export function HomePage() {
  return (
    <section className="page">
      <PageMeta
        title="aroundd"
        description={DEFAULT_DESCRIPTION}
        path="/"
      />
      <h1>Pick a town</h1>
      <p className="lead">
        Places and events for Savannah, Charleston, and Hilton Head.
      </p>
      <ul className="town-list">
        {TOWNS.map((town) => (
          <li key={town.slug}>
            <Link to={`/${town.slug}`}>{town.label}</Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
