import { useEffect, useState, type ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { LiveAlert, LiveStatus } from '../components/LiveMessage'
import { PageMeta } from '../components/PageMeta'
import { isAdminEmail } from '../lib/admin'
import { useAuth } from '../lib/auth'
import { formatEventCardDateTime } from '../lib/eventDateTime'
import { eventTypeLabel } from '../lib/eventTypes'
import {
  formatDayList,
  formatTimeRange,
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
  const [loadedSlug, setLoadedSlug] = useState<string | null>(null)
  const loading = loadedSlug !== townSlug
  const [error, setError] = useState<string | null>(null)
  const [events, setEvents] = useState<TownWeekEvent[]>([])
  const [happyHours, setHappyHours] = useState<HappyHour[]>([])
  const [groups, setGroups] = useState<CommunityGroup[]>([])
  const [news, setNews] = useState<NewsItem[]>([])
  const [guides, setGuides] = useState<Guide[]>([])

  useEffect(() => {
    if (!townSlug) return
    let cancelled = false
    let townLoaded = false

    getTownBySlug(townSlug)
      .then(async (loaded) => {
        if (cancelled) return
        townLoaded = true
        setError(null)
        setMissing(!loaded)
        setTown(loaded)
        if (!loaded) return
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
        if (cancelled) return
        if (!townLoaded) setTown(null)
        setError(err instanceof Error ? err.message : 'Failed to load this town')
      })
      .finally(() => {
        if (!cancelled) setLoadedSlug(townSlug)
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
          description="Events over the next seven days."
          empty="Nothing scheduled this week."
          count={events.length}
          addHref={isAdmin ? '/admin/events' : null}
        >
          <ul className="card-grid">
            {events.map((event, index) => {
              const venue = event.shop?.name ?? event.venue_name
              const neighborhood = event.shop?.neighborhood ?? null
              const cardContent = (
                <>
                  <div className={`event-card-top event-card-top-${index % 4}`}>
                    <span className="event-card-pill">
                      {formatEventCardDateTime(event.starts_at, event.timezone)}
                    </span>
                  </div>
                  <div className="event-card-body">
                    <p className="event-card-type">{eventTypeLabel(event.event_type)}</p>
                    <h3>{event.title}</h3>
                    {venue ? (
                      <p>
                        {venue}
                        {neighborhood ? ` · ${neighborhood}` : ''}
                      </p>
                    ) : null}
                    {event.status === 'cancelled' ? (
                      <span className="tag">Cancelled</span>
                    ) : event.is_free ? (
                      <span className="badge">Free</span>
                    ) : null}
                  </div>
                </>
              )
              const href = event.event_url || (event.shop ? `/events/${event.id}` : null)
              return (
                <li key={event.id}>
                  {href ? (
                    <a
                      className="event-card"
                      href={href}
                      {...(event.event_url ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                    >
                      {cardContent}
                    </a>
                  ) : (
                    <div className="event-card">{cardContent}</div>
                  )}
                </li>
              )
            })}
          </ul>
          <p className="see-all">
            <Link to={`/events/${town.slug}`}>See all events</Link>
          </p>
        </HubSection>

        <div className="hub-split">
          <HubSection
            title="Happy hours"
            description="Where to go when the workday ends."
            empty="No happy hours added yet."
            count={sortedHours.length}
            addHref={isAdmin ? `/admin/happy-hours?town=${town.slug}` : null}
            className="hub-panel hub-panel-hours"
          >
            <ul className="panel-list">
              {sortedHours.map((hour) => {
                const onNow = isHappyHourOnNow(hour.days, hour.start_time, hour.end_time, town.timezone)
                return (
                  <li key={hour.id} className="hour-row">
                    <div className="hour-main">
                      <h3>
                        {hour.shop?.name ?? 'Place'}
                        {onNow ? <span className="badge">On now</span> : null}
                      </h3>
                      <p>{hour.deal}</p>
                    </div>
                    <div className="hour-when">
                      <span className="hour-days">{formatDayList(hour.days)}</span>
                      <span className="hour-time">{formatTimeRange(hour.start_time, hour.end_time)}</span>
                    </div>
                  </li>
                )
              })}
            </ul>
          </HubSection>

          <HubSection
            title="Find your people"
            description="Groups that meet around town."
            empty="No groups added yet."
            count={groups.length}
            addHref={isAdmin ? `/admin/groups?town=${town.slug}` : null}
            className="hub-panel hub-panel-people"
          >
            <ul className="panel-list">
              {groups.map((group) => (
                <li key={group.id} className="group-row">
                  <span className="group-mark" aria-hidden="true">
                    {group.name.trim().charAt(0).toUpperCase()}
                  </span>
                  <div className="group-copy">
                    <h3>{group.name}</h3>
                    <div className="tag-row">
                      <span className="tag">{GROUP_CATEGORY_LABELS[group.category] ?? group.category}</span>
                      {group.is_newcomer_friendly ? <span className="tag">Newcomer friendly</span> : null}
                    </div>
                    {group.meets_text ? <p>{group.meets_text}</p> : null}
                    {group.join_url ? (
                      <p>
                        <a href={group.join_url} target="_blank" rel="noopener noreferrer">
                          Join via {group.join_platform ? JOIN_PLATFORM_LABELS[group.join_platform] : 'link'} →
                        </a>
                      </p>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          </HubSection>
        </div>

        <HubSection
          title="Town news"
          description="The latest from local sources."
          empty="No news yet."
          count={news.length}
          addHref={isAdmin ? `/admin/news?town=${town.slug}` : null}
        >
          <ul className="news-list">
            {news.map((item) => (
              <li key={item.id} className="news-row">
                <span className="tag">{NEWS_CATEGORY_LABELS[item.category] ?? item.category}</span>
                <h3>{item.title}</h3>
                {item.summary ? <p>{item.summary}</p> : null}
                <p className="hub-meta">
                  {formatPublishedDate(item.published_on)}
                  {item.source_url ? (
                    <>
                      {' · '}
                      <a href={item.source_url} target="_blank" rel="noopener noreferrer">
                        Read more at {item.source_name} →
                      </a>
                    </>
                  ) : null}
                </p>
              </li>
            ))}
          </ul>
        </HubSection>

        <HubSection
          title="New here?"
          description="Short guides for getting oriented."
          empty="No guides yet."
          count={guides.length}
          addHref={isAdmin ? `/admin/guides?town=${town.slug}` : null}
        >
          <ul className="card-grid">
            {guides.map((guide, index) => (
              <li key={guide.id}>
                <Link className={`guide-card guide-tint-${index % 4}`} to={`/${town.slug}/guides/${guide.slug}`}>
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
  description,
  empty,
  count,
  addHref,
  className,
  children,
}: {
  title: string
  description: string
  empty: string
  count: number
  addHref: string | null
  className?: string
  children: ReactNode
}) {
  return (
    <section className={className ? `hub-section ${className}` : 'hub-section'}>
      <div className="hub-section-header">
        <div>
          <h2>{title}</h2>
          <p className="hub-section-desc">{description}</p>
        </div>
        {addHref ? <Link to={addHref}>Add</Link> : null}
      </div>
      {count === 0 ? <p className="hub-empty">{empty}</p> : children}
    </section>
  )
}
