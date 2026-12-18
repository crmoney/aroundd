import { useEffect, useState, type ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { LiveAlert, LiveStatus } from '../components/LiveMessage'
import { PageMeta } from '../components/PageMeta'
import { isAdminEmail } from '../lib/admin'
import { useAuth } from '../lib/auth'
import { formatEventCardDateTime } from '../lib/eventDateTime'
import { eventTypeLabel } from '../lib/eventTypes'
import {
  formatHappyHourWindow,
  isHappyHourOnNow,
} from '../lib/happyHourTime'
import {
  GROUP_CATEGORY_LABELS,
  JOIN_PLATFORM_LABELS,
  NEWS_CATEGORY_LABELS,
  formatPublishedDate,
  listCurrentNews,
  listGroups,
  listGuides,
  listHappyHours,
  listTownWeekEvents,
  type CommunityGroup,
  type Guide,
  type HappyHour,
  type NewsItem,
  type TownWeekEvent,
} from '../lib/hubContent'
import { getTownBySlug, type Town } from '../lib/towns'

export function TownPage() {
  const { townSlug } = useParams()
  const { user } = useAuth()
  const isAdmin = isAdminEmail(user?.email)
  const [town, setTown] = useState<Town | null>(null)
  const [missing, setMissing] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [events, setEvents] = useState<TownWeekEvent[]>([])
  const [happyHours, setHappyHours] = useState<HappyHour[]>([])
  const [groups, setGroups] = useState<CommunityGroup[]>([])
  const [news, setNews] = useState<NewsItem[]>([])
  const [guides, setGuides] = useState<Guide[]>([])

  useEffect(() => {
    if (!townSlug) return
    let cancelled = false
    setLoading(true)
    setError(null)
    setMissing(false)

    getTownBySlug(townSlug)
      .then(async (loaded) => {
        if (cancelled) return
        if (!loaded) {
          setTown(null)
          setMissing(true)
          return
        }
        setTown(loaded)
        const [weekEvents, hours, people, items, townGuides] = await Promise.all([
          listTownWeekEvents(loaded.slug),
          listHappyHours(loaded.slug),
          listGroups(loaded.slug),
          listCurrentNews(loaded.slug),
          listGuides(loaded.slug),
        ])
        if (cancelled) return
        setEvents(weekEvents)
        setHappyHours(hours)
        setGroups(people)
        setNews(items)
        setGuides(townGuides)
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load this town')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [townSlug])

  if (loading) {
    return (
      <section className="page">
        <LiveStatus message="Loading town…" />
      </section>
    )
  }

  if (!town) {
    return (
      <section className="page">
        <PageMeta
          title={missing ? 'Town not found | aroundd' : 'Town | aroundd'}
          description="This town is not on aroundd."
          path={`/${townSlug ?? ''}`}
          noIndex
        />
        <h1>{missing ? 'Town not found' : 'Could not load this town'}</h1>
        <p className="lead">{error ?? 'This town is not on aroundd.'}</p>
        <Link to="/">All towns</Link>
      </section>
    )
  }

  const sortedHours = [...happyHours].sort((a, b) => {
    const aNow = isHappyHourOnNow(a.days, a.start_time, a.end_time, town.timezone)
    const bNow = isHappyHourOnNow(b.days, b.start_time, b.end_time, town.timezone)
    if (aNow !== bNow) return aNow ? -1 : 1
    return (a.shop?.name ?? '').localeCompare(b.shop?.name ?? '')
  })

  return (
    <>
      <PageMeta
        title={`${town.name}, ${town.state} | aroundd`}
        description="What's happening, where to go, and how to find your people."
        path={`/${town.slug}`}
      />
      <header className="town-hero" style={{ backgroundImage: town.hero_image ? `url(${town.hero_image})` : undefined }}>
        <div className="town-hero-overlay" aria-hidden="true" />
        <div className="town-hero-copy">
          <h1>{town.name}</h1>
          <p>What&apos;s happening, where to go, and how to find your people.</p>
        </div>
      </header>
      <section className="page town-page">
        {error ? <LiveAlert message={error} /> : null}

        <HubSection
          title="This week"
          empty="Nothing scheduled this week."
          count={events.length}
          addHref={isAdmin ? '/admin/events' : null}
        >
          <ul className="hub-list">
            {events.map((event) => {
              const href = event.event_url || `/events/${event.id}`
              const external = Boolean(event.event_url)
              return (
                <li key={event.id} className="hub-row">
                  <p className="hub-meta">
                    {formatEventCardDateTime(event.starts_at, event.timezone)}
                    {' · '}
                    {eventTypeLabel(event.event_type)}
                  </p>
                  <h3>
                    <a href={href} {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
                      {event.title}
                    </a>
                  </h3>
                  <p>
                    {event.shop.name}
                    {event.shop.neighborhood ? ` · ${event.shop.neighborhood}` : ''}
                  </p>
                  {event.is_free ? <span className="badge">Free</span> : null}
                </li>
              )
            })}
          </ul>
          {events.length > 0 ? (
            <p>
              <Link to={`/events/${town.slug}`}>See all events</Link>
            </p>
          ) : null}
        </HubSection>

        <HubSection
          title="Happy hours"
          empty="No happy hours added yet."
          count={sortedHours.length}
          addHref={isAdmin ? `/admin/happy-hours?town=${town.slug}` : null}
        >
          <ul className="hub-list">
            {sortedHours.map((hour) => {
              const onNow = isHappyHourOnNow(hour.days, hour.start_time, hour.end_time, town.timezone)
              return (
                <li key={hour.id} className="hub-row">
                  <h3>
                    {hour.shop?.name ?? 'Place'}
                    {onNow ? <span className="badge">On now</span> : null}
                  </h3>
                  <p>{hour.deal}</p>
                  <p className="hub-meta">{formatHappyHourWindow(hour.days, hour.start_time, hour.end_time)}</p>
                </li>
              )
            })}
          </ul>
        </HubSection>

        <HubSection
          title="Find your people"
          empty="No groups added yet."
          count={groups.length}
          addHref={isAdmin ? `/admin/groups?town=${town.slug}` : null}
        >
          <ul className="hub-list">
            {groups.map((group) => (
              <li key={group.id} className="hub-row">
                <h3>
                  {group.name}
                  {group.is_newcomer_friendly ? <span className="badge">Newcomer friendly</span> : null}
                </h3>
                {group.meets_text ? <p>{group.meets_text}</p> : null}
                <p className="hub-meta">{GROUP_CATEGORY_LABELS[group.category] ?? group.category}</p>
                {group.join_url ? (
                  <p>
                    <a href={group.join_url} target="_blank" rel="noopener noreferrer">
                      Join via {group.join_platform ? JOIN_PLATFORM_LABELS[group.join_platform] : 'link'}
                    </a>
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        </HubSection>

        <HubSection
          title="Town news"
          empty="No news yet."
          count={news.length}
          addHref={isAdmin ? `/admin/news?town=${town.slug}` : null}
        >
          <ul className="hub-list">
            {news.map((item) => (
              <li key={item.id} className="hub-row">
                <h3>{item.title}</h3>
                {item.summary ? <p>{item.summary}</p> : null}
                <p className="hub-meta">
                  {NEWS_CATEGORY_LABELS[item.category] ?? item.category}
                  {' · '}
                  {formatPublishedDate(item.published_on)}
                </p>
                {item.source_url ? (
                  <p>
                    <a href={item.source_url} target="_blank" rel="noopener noreferrer">
                      Read more at {item.source_name}
                    </a>
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        </HubSection>

        <HubSection
          title="New here?"
          empty="No guides yet."
          count={guides.length}
          addHref={isAdmin ? `/admin/guides?town=${town.slug}` : null}
        >
          <ul className="hub-list">
            {guides.map((guide) => (
              <li key={guide.id}>
                <Link className="guide-card" to={`/${town.slug}/guides/${guide.slug}`}>
                  <h3>{guide.title}</h3>
                  {guide.subtitle ? <p className="hub-meta">{guide.subtitle}</p> : null}
                </Link>
              </li>
            ))}
          </ul>
        </HubSection>
      </section>
    </>
  )
}

function HubSection({
  title,
  empty,
  count,
  addHref,
  children,
}: {
  title: string
  empty: string
  count: number
  addHref: string | null
  children: ReactNode
}) {
  return (
    <section className="hub-section">
      <div className="hub-section-header">
        <h2>{title}</h2>
        {addHref ? <Link to={addHref}>Add</Link> : null}
      </div>
      {count === 0 ? <p>{empty}</p> : children}
    </section>
  )
}
