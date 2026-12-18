import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { AdminGate } from '../components/AdminGate'
import { AdminNav } from '../components/AdminNav'
import { LiveAlert, LiveStatus } from '../components/LiveMessage'
import { PageMeta } from '../components/PageMeta'
import { formatEventCardDateTime } from '../lib/eventDateTime'
import { eventTypeLabel } from '../lib/eventTypes'
import { NEWS_CATEGORY_LABELS, formatPublishedDate, recordErrorMessage } from '../lib/hubContent'
import {
  approveAllFromSource,
  loadReviewQueue,
  setReviewItemStatus,
  trustSource,
  type ReviewKind,
  type ReviewQueue,
  type ReviewSourceRef,
} from '../lib/reviewQueue'
import { listTowns, type Town } from '../lib/towns'

const EMPTY_QUEUE: ReviewQueue = {
  events: [],
  news: [],
  eventSources: new Map(),
  newsSources: new Map(),
}

export function AdminReviewPage() {
  return (
    <AdminGate>
      <ReviewAdmin />
    </AdminGate>
  )
}

function ReviewAdmin() {
  const [searchParams, setSearchParams] = useSearchParams()
  const townFilter = searchParams.get('town') ?? ''
  const [towns, setTowns] = useState<Town[]>([])
  const [queue, setQueue] = useState<ReviewQueue>(EMPTY_QUEUE)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  async function reload() {
    try {
      setQueue(await loadReviewQueue())
    } catch (err) {
      setError(recordErrorMessage(err, 'Failed to load the review queue'))
    }
  }

  useEffect(() => {
    let cancelled = false
    Promise.all([listTowns(), loadReviewQueue()])
      .then(([townRows, nextQueue]) => {
        if (cancelled) return
        setTowns(townRows)
        setQueue(nextQueue)
      })
      .catch((err) => {
        if (!cancelled) setError(recordErrorMessage(err, 'Failed to load the review queue'))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const townNames = useMemo(() => new Map(towns.map((town) => [town.slug, town.name])), [towns])
  const events = useMemo(
    () => (townFilter ? queue.events.filter((event) => event.town === townFilter) : queue.events),
    [queue.events, townFilter],
  )
  const news = useMemo(
    () => (townFilter ? queue.news.filter((item) => item.town === townFilter) : queue.news),
    [queue.news, townFilter],
  )

  const pendingBySource = useMemo(() => {
    const counts = new Map<string, number>()
    for (const event of queue.events) {
      if (event.source_id) counts.set(`event:${event.source_id}`, (counts.get(`event:${event.source_id}`) ?? 0) + 1)
    }
    for (const item of queue.news) {
      if (item.news_source_id) {
        counts.set(`news:${item.news_source_id}`, (counts.get(`news:${item.news_source_id}`) ?? 0) + 1)
      }
    }
    return counts
  }, [queue])

  function townName(slug: string | null): string {
    if (!slug) return ''
    return townNames.get(slug) ?? slug
  }

  async function runAction(action: () => Promise<string | null>, fallback: string) {
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const message = await action()
      if (message) setNotice(message)
      await reload()
    } catch (err) {
      setError(recordErrorMessage(err, fallback))
    } finally {
      setBusy(false)
    }
  }

  function setStatus(kind: ReviewKind, id: string, status: 'published' | 'hidden') {
    void runAction(async () => {
      await setReviewItemStatus(kind, id, status)
      return null
    }, 'Failed to update item')
  }

  function approveAll(kind: ReviewKind, source: ReviewSourceRef) {
    void runAction(async () => {
      const count = await approveAllFromSource(kind, source.id)
      return `Approved ${count} from ${source.label}.`
    }, 'Failed to approve items')
  }

  function trust(kind: ReviewKind, source: ReviewSourceRef) {
    void runAction(async () => {
      const count = await trustSource(kind, source.id)
      return `${source.label} is now trusted. Approved ${count} waiting item${count === 1 ? '' : 's'}; new items will publish automatically.`
    }, 'Failed to trust source')
  }

  function sourceActions(kind: ReviewKind, source: ReviewSourceRef | undefined) {
    if (!source) return null
    const waiting = pendingBySource.get(`${kind}:${source.id}`) ?? 0
    return (
      <>
        {waiting > 1 ? (
          <button type="button" className="text-button" disabled={busy} onClick={() => approveAll(kind, source)}>
            Approve all {waiting} from this source
          </button>
        ) : null}
        {source.auto_publish ? null : (
          <button type="button" className="text-button" disabled={busy} onClick={() => trust(kind, source)}>
            Trust this source
          </button>
        )}
      </>
    )
  }

  function sourceLine(source: ReviewSourceRef | undefined, fallback: string | null) {
    if (source) {
      return (
        <a href={source.url} target="_blank" rel="noopener noreferrer">
          {source.label}
        </a>
      )
    }
    return fallback ?? 'Added by hand'
  }

  return (
    <section className="page">
      <PageMeta title="Review | aroundd" description="Admin review queue." path="/admin/review" noIndex />
      <AdminNav />
      <h1>Review</h1>
      <p className="lead">
        New events and news from sources that aren&apos;t trusted yet. Nothing here is on the site until you approve
        it. <Link to="/admin/sources">Manage sources</Link>
      </p>

      <div className="admin-toolbar">
        <label className="field">
          <span>Town</span>
          <select
            value={townFilter}
            onChange={(event) => {
              const next = new URLSearchParams(searchParams)
              if (event.target.value) next.set('town', event.target.value)
              else next.delete('town')
              setSearchParams(next, { replace: true })
            }}
          >
            <option value="">All towns</option>
            {towns.map((town) => (
              <option key={town.slug} value={town.slug}>
                {town.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      {loading ? <LiveStatus message="Loading review queue…" /> : null}
      {error ? <LiveAlert message={error} /> : null}
      {notice ? (
        <p className="notice" role="status">
          {notice}
        </p>
      ) : null}

      <h2>Events ({events.length})</h2>
      {!loading && events.length === 0 ? <p className="hub-empty">No events waiting for review.</p> : null}
      <ul className="review-list">
        {events.map((event) => {
          const source = event.source_id ? queue.eventSources.get(event.source_id) : undefined
          const place = event.shop?.name ?? event.venue_name
          return (
            <li key={event.id} className="review-item">
              <h3>{event.title}</h3>
              <p className="hub-meta">
                {formatEventCardDateTime(event.starts_at, event.timezone)} · {eventTypeLabel(event.event_type)}
                {event.is_free ? ' · Free' : event.price_text ? ` · ${event.price_text}` : ''}
              </p>
              <p>
                {place ?? 'No place'}
                {!event.shop && event.venue_address ? ` · ${event.venue_address}` : ''}
                {event.town ? ` · ${townName(event.town)}` : ''}
                {!event.shop ? <span className="tag">Not matched to a place</span> : null}
              </p>
              <p className="hub-meta">
                From {sourceLine(source, event.source_url)}
                {event.event_url ? (
                  <>
                    {' · '}
                    <a href={event.event_url} target="_blank" rel="noopener noreferrer">
                      Event page
                    </a>
                  </>
                ) : null}
              </p>
              <p className="form-actions">
                <button
                  type="button"
                  className="text-button"
                  disabled={busy}
                  onClick={() => setStatus('event', event.id, 'published')}
                >
                  Approve
                </button>
                <Link to={`/admin/events?edit=${event.id}`}>Edit</Link>
                <button
                  type="button"
                  className="text-button"
                  disabled={busy}
                  onClick={() => setStatus('event', event.id, 'hidden')}
                >
                  Hide
                </button>
                {sourceActions('event', source)}
              </p>
            </li>
          )
        })}
      </ul>

      <h2>News ({news.length})</h2>
      {!loading && news.length === 0 ? <p className="hub-empty">No news waiting for review.</p> : null}
      <ul className="review-list">
        {news.map((item) => {
          const source = item.news_source_id ? queue.newsSources.get(item.news_source_id) : undefined
          return (
            <li key={item.id} className="review-item">
              <h3>{item.title}</h3>
              <p className="hub-meta">
                {NEWS_CATEGORY_LABELS[item.category] ?? item.category} · {townName(item.town)} ·{' '}
                {formatPublishedDate(item.published_on)}
                {item.expires_on ? ` · Until ${formatPublishedDate(item.expires_on)}` : ''}
              </p>
              {item.summary ? <p>{item.summary}</p> : null}
              <p className="hub-meta">
                From {sourceLine(source, item.source_name)} ·{' '}
                <a href={item.source_url} target="_blank" rel="noopener noreferrer">
                  Original
                </a>
              </p>
              <p className="form-actions">
                <button
                  type="button"
                  className="text-button"
                  disabled={busy}
                  onClick={() => setStatus('news', item.id, 'published')}
                >
                  Approve
                </button>
                <Link to={`/admin/news?edit=${item.id}`}>Edit</Link>
                <button
                  type="button"
                  className="text-button"
                  disabled={busy}
                  onClick={() => setStatus('news', item.id, 'hidden')}
                >
                  Hide
                </button>
                {sourceActions('news', source)}
              </p>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
