import { Link, useParams } from 'react-router-dom'
import { EventsBrowse } from '../components/events/EventsBrowse'
import { getMetroAreaBySlug } from '../lib/metroAreas'

export function EventsAreaPage() {
  const { areaSlug } = useParams()
  const slug = areaSlug?.trim() ?? ''
  const metro = slug ? getMetroAreaBySlug(slug) : undefined

  if (!metro) {
    return (
      <section className="page events-page">
        <h1>Area not found</h1>
        <p>
          <Link to="/events?pick=1">Pick a city or area</Link>
        </p>
      </section>
    )
  }

  return <EventsBrowse areaSlug={metro.slug} />
}
