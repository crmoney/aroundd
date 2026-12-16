import { useEffect, useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import { AuthorFollowButton } from '../components/authors/AuthorFollowButton'
import { EventCompactRow } from '../components/EventCompactRow'
import { LiveAlert, LiveStatus } from '../components/LiveMessage'
import { PageMeta } from '../components/PageMeta'
import { trackAuthorPageView } from '../lib/analytics'
import {
  fetchUpcomingEventsMatchingAuthorKey,
  resolveAuthorBySlug,
  sortAuthorEventsByProximity,
} from '../lib/authorEvents'
import { fetchVisitorGeo } from '../lib/geo'
import type { ShopEventWithShop } from '../lib/eventTypes'
import { NotFoundPage } from './NotFoundPage'

export function AuthorPage() {
  const { authorSlug } = useParams()
  const slug = authorSlug?.trim() ?? ''
  const [displayName, setDisplayName] = useState<string | null>(null)
  const [authorKeyValue, setAuthorKeyValue] = useState<string | null>(null)
  const [events, setEvents] = useState<ShopEventWithShop[]>([])
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!slug) return
    let cancelled = false
    setLoading(true)
    setError(null)
    setNotFound(false)

    Promise.all([resolveAuthorBySlug(slug), fetchVisitorGeo().catch(() => null)])
      .then(async ([resolved, geo]) => {
        if (cancelled) return
        if (!resolved) {
          setNotFound(true)
          return
        }
        setDisplayName(resolved.displayName)
        setAuthorKeyValue(resolved.authorKey)
        trackAuthorPageView()

        const rows = await fetchUpcomingEventsMatchingAuthorKey(
          resolved.authorKey,
          resolved.displayName,
        )
        if (cancelled) return
        setEvents(
          sortAuthorEventsByProximity(
            rows,
            geo?.lat ?? null,
            geo?.lon ?? null,
          ),
        )
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load author')
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [slug])

  const jsonLd = useMemo(() => {
    if (!displayName) return null
    return {
      '@context': 'https://schema.org',
      '@type': 'Person',
      name: displayName,
    }
  }, [displayName])

  if (!slug) return <NotFoundPage />
  if (loading) {
    return (
      <section className="page author-page">
        <LiveStatus message="Loading author…" />
      </section>
    )
  }
  if (notFound || !displayName || !authorKeyValue) {
    return <NotFoundPage />
  }

  const pageTitle = `${displayName} events at independent bookstores | Attyc`
  const description = `Upcoming bookstore and record shop events featuring ${displayName}.`

  return (
    <section className="page author-page">
      <PageMeta title={pageTitle} description={description} path={`/authors/${slug}`} />
      {jsonLd ? (
        <script type="application/ld+json">{JSON.stringify(jsonLd)}</script>
      ) : null}

      <header className="author-page-header">
        <h1>{displayName}</h1>
        <AuthorFollowButton displayName={displayName} />
      </header>

      {error ? <LiveAlert message={error} /> : null}

      {events.length === 0 ? (
        <p className="author-page-empty">
          No upcoming indie bookstore events — follow to hear about the next one.
        </p>
      ) : (
        <ul className="events-day-list author-page-events">
          {events.map((event) => (
            <li key={event.id}>
              <EventCompactRow event={event} showPeople />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
