import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { AdminGate } from '../components/AdminGate'
import { AdminNav } from '../components/AdminNav'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { LiveAlert, LiveStatus } from '../components/LiveMessage'
import { PageMeta } from '../components/PageMeta'
import { ShopPicker } from '../components/ShopPicker'
import {
  createEventSource,
  deleteEventSource,
  eventSourceLabel,
  eventSourceTown,
  getEventSources,
  syncEventSourceNow,
  updateEventSource,
} from '../lib/eventSources'
import {
  EVENT_SOURCE_KINDS,
  EVENT_SOURCE_KIND_LABELS,
  type EventSourceKind,
  type ShopEventSourceWithShop,
} from '../lib/eventTypes'
import { formatRelativeTime } from '../lib/formatRelative'
import { isHttpUrl, recordErrorMessage } from '../lib/hubContent'
import { friendlySourceStatus } from '../lib/sourceStatus'
import {
  createNewsSource,
  deleteNewsSource,
  listNewsSources,
  syncNewsSourceNow,
  updateNewsSource,
  type NewsSource,
} from '../lib/newsSources'
import type { ShopTagOption } from '../lib/shops'
import { listTowns, type Town } from '../lib/towns'

type Tab = 'events' | 'news'

function statusLabel(status: string | null): string {
  if (!status) return '—'
  return friendlySourceStatus(status)
}

/** Raw code and stored error, kept on hover for debugging. */
function statusTitle(status: string | null, error: string | null): string | undefined {
  if (!status) return undefined
  return error ? `${status}: ${error}` : status
}

type EventSourceForm = {
  town: string
  kind: EventSourceKind
  shop: ShopTagOption | null
  url: string
  label: string
  autoPublish: boolean
}

type NewsSourceForm = {
  town: string
  name: string
  feedUrl: string
  autoPublish: boolean
}

type DeleteTarget =
  | { tab: 'events'; source: ShopEventSourceWithShop }
  | { tab: 'news'; source: NewsSource }

export function AdminSourcesPage() {
  return (
    <AdminGate>
      <SourcesAdmin />
    </AdminGate>
  )
}

function SourcesAdmin() {
  const [searchParams, setSearchParams] = useSearchParams()
  const tab: Tab = searchParams.get('tab') === 'news' ? 'news' : 'events'
  const townFilter = searchParams.get('town') ?? ''

  const [towns, setTowns] = useState<Town[]>([])
  const [eventSources, setEventSources] = useState<ShopEventSourceWithShop[]>([])
  const [newsSources, setNewsSources] = useState<NewsSource[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [syncingId, setSyncingId] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [eventForm, setEventForm] = useState<EventSourceForm | null>(null)
  const [newsForm, setNewsForm] = useState<NewsSourceForm | null>(null)

  async function reload() {
    const [eventRows, newsRows] = await Promise.all([getEventSources(), listNewsSources()])
    setEventSources(eventRows)
    setNewsSources(newsRows)
  }

  useEffect(() => {
    let cancelled = false
    Promise.all([listTowns(), getEventSources(), listNewsSources()])
      .then(([townRows, eventRows, newsRows]) => {
        if (cancelled) return
        setTowns(townRows)
        setEventSources(eventRows)
        setNewsSources(newsRows)
      })
      .catch((err) => {
        if (!cancelled) setError(recordErrorMessage(err, 'Failed to load sources'))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const townNames = useMemo(() => new Map(towns.map((town) => [town.slug, town.name])), [towns])

  const visibleEventSources = useMemo(
    () =>
      townFilter
        ? eventSources.filter((source) => eventSourceTown(source) === townFilter)
        : eventSources,
    [eventSources, townFilter],
  )
  const visibleNewsSources = useMemo(
    () => (townFilter ? newsSources.filter((source) => source.town === townFilter) : newsSources),
    [newsSources, townFilter],
  )

  function setParam(key: 'tab' | 'town', value: string) {
    const next = new URLSearchParams(searchParams)
    if (value) next.set(key, value)
    else next.delete(key)
    setSearchParams(next, { replace: true })
  }

  function townName(slug: string | null): string {
    if (!slug) return '—'
    return townNames.get(slug) ?? slug
  }

  async function runAction(action: () => Promise<void>, fallback: string) {
    setError(null)
    setNotice(null)
    try {
      await action()
      await reload()
    } catch (err) {
      setError(recordErrorMessage(err, fallback))
    }
  }

  async function handleAddEventSource(event: FormEvent) {
    event.preventDefault()
    if (!eventForm) return
    const url = eventForm.url.trim()
    if (!eventForm.town) {
      setError('Choose a town.')
      return
    }
    if (eventForm.kind === 'venue_page' && !eventForm.shop) {
      setError('Choose the place this venue page belongs to.')
      return
    }
    if (!isHttpUrl(url)) {
      setError('URL must start with http:// or https://')
      return
    }
    setSubmitting(true)
    await runAction(async () => {
      await createEventSource({
        town: eventForm.town,
        kind: eventForm.kind,
        shopId: eventForm.shop?.id ?? null,
        url,
        label: eventForm.label,
        autoPublish: eventForm.autoPublish,
      })
      setEventForm(null)
    }, 'Failed to add event source')
    setSubmitting(false)
  }

  async function handleAddNewsSource(event: FormEvent) {
    event.preventDefault()
    if (!newsForm) return
    const feedUrl = newsForm.feedUrl.trim()
    if (!newsForm.town || !newsForm.name.trim()) {
      setError('Town and name are required.')
      return
    }
    if (!isHttpUrl(feedUrl)) {
      setError('Feed URL must start with http:// or https://')
      return
    }
    setSubmitting(true)
    await runAction(async () => {
      await createNewsSource({
        town: newsForm.town,
        name: newsForm.name,
        feedUrl,
        autoPublish: newsForm.autoPublish,
      })
      setNewsForm(null)
    }, 'Failed to add news feed')
    setSubmitting(false)
  }

  async function handleCheckEventSource(source: ShopEventSourceWithShop) {
    setSyncingId(source.id)
    await runAction(async () => {
      const { check, summary } = await syncEventSourceNow(source.id)
      if (!check.ok || !summary) {
        setError(`${eventSourceLabel(source)}: ${check.message}`)
        return
      }
      const found = summary.sourceResults[0]?.foundCount ?? 0
      setNotice(
        `${eventSourceLabel(source)}: found ${found}, ${summary.addedPublished} published, ${summary.addedPending} waiting for review, ${summary.updated} updated${summary.saveErrors ? `, ${summary.saveErrors} could not be saved` : ''}.${check.detail ? ` ${check.detail}.` : ''}`,
      )
    }, 'Check failed')
    setSyncingId(null)
  }

  async function handleCheckNewsSource(source: NewsSource) {
    setSyncingId(source.id)
    await runAction(async () => {
      const { check, summary } = await syncNewsSourceNow(source.id)
      if (!check.ok || !summary) {
        setError(`${source.name}: ${check.message}`)
        return
      }
      setNotice(
        `${source.name}: ${summary.addedPublished} published, ${summary.addedPending} waiting for review, ${summary.skippedIrrelevant} not relevant${summary.aiErrors + summary.saveErrors ? `, ${summary.aiErrors + summary.saveErrors} errors` : ''}.`,
      )
    }, 'Check failed')
    setSyncingId(null)
  }

  function openDelete(target: DeleteTarget) {
    setDeleteError(null)
    setDeleteTarget(target)
  }

  function closeDelete() {
    if (deleting) return
    setDeleteTarget(null)
    setDeleteError(null)
  }

  async function handleDeleteConfirm() {
    if (!deleteTarget) return
    const target = deleteTarget
    const label = target.tab === 'events' ? eventSourceLabel(target.source) : target.source.name
    setDeleting(true)
    setDeleteError(null)
    setError(null)
    setNotice(null)
    try {
      if (target.tab === 'events') await deleteEventSource(target.source.id)
      else await deleteNewsSource(target.source.id)
    } catch (err) {
      const message = recordErrorMessage(err, 'Failed to delete source')
      console.error('Delete source failed:', { sourceId: target.source.id, error: err })
      setDeleteError(message)
      setError(`Could not delete ${label}: ${message}`)
      setDeleting(false)
      return
    }
    setDeleting(false)
    setDeleteTarget(null)
    setNotice(`Deleted ${label}.`)
    try {
      await reload()
    } catch (err) {
      setError(recordErrorMessage(err, 'Deleted, but the list could not be refreshed'))
    }
  }

  function townSelect(value: string, onChange: (town: string) => void) {
    return (
      <label className="field">
        <span>Town</span>
        <select value={value} onChange={(event) => onChange(event.target.value)} required>
          <option value="">Choose a town</option>
          {towns.map((town) => (
            <option key={town.slug} value={town.slug}>
              {town.name}
            </option>
          ))}
        </select>
      </label>
    )
  }

  return (
    <section className="page">
      <PageMeta title="Sources | aroundd" description="Admin sources." path="/admin/sources" noIndex />
      <AdminNav />
      <h1>Sources</h1>
      <p className="lead">
        Pages and feeds checked every night. New items from sources that aren&apos;t trusted wait in the{' '}
        <Link to="/admin/review">review queue</Link>.
      </p>

      <div className="quick-tabs" role="tablist" aria-label="Source type">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'events'}
          className={tab === 'events' ? 'quick-tab quick-tab-active' : 'quick-tab'}
          onClick={() => setParam('tab', '')}
        >
          Event sources
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'news'}
          className={tab === 'news' ? 'quick-tab quick-tab-active' : 'quick-tab'}
          onClick={() => setParam('tab', 'news')}
        >
          News feeds
        </button>
      </div>

      <div className="admin-toolbar">
        <label className="field">
          <span>Town</span>
          <select value={townFilter} onChange={(event) => setParam('town', event.target.value)}>
            <option value="">All towns</option>
            {towns.map((town) => (
              <option key={town.slug} value={town.slug}>
                {town.name}
              </option>
            ))}
          </select>
        </label>
        {tab === 'events' ? (
          <button
            type="button"
            className="button"
            onClick={() =>
              setEventForm({
                town: townFilter,
                kind: 'venue_page',
                shop: null,
                url: '',
                label: '',
                autoPublish: false,
              })
            }
          >
            Add event source
          </button>
        ) : (
          <button
            type="button"
            className="button"
            onClick={() => setNewsForm({ town: townFilter, name: '', feedUrl: '', autoPublish: false })}
          >
            Add news feed
          </button>
        )}
      </div>

      {loading ? <LiveStatus message="Loading sources…" /> : null}
      {error ? <LiveAlert message={error} /> : null}
      {notice ? (
        <p className="notice" role="status">
          {notice}
        </p>
      ) : null}

      {tab === 'events' && eventForm ? (
        <form className="stack-form" onSubmit={handleAddEventSource}>
          <h2>New event source</h2>
          {townSelect(eventForm.town, (town) => setEventForm({ ...eventForm, town, shop: null }))}
          <label className="field">
            <span>Kind</span>
            <select
              value={eventForm.kind}
              onChange={(event) => setEventForm({ ...eventForm, kind: event.target.value as EventSourceKind })}
            >
              {EVENT_SOURCE_KINDS.map((kind) => (
                <option key={kind} value={kind}>
                  {EVENT_SOURCE_KIND_LABELS[kind]}
                </option>
              ))}
            </select>
            <span className="form-help">
              A venue page lists one place&apos;s events. Calendar feeds and town calendars can cover many
              places; each event is matched to a place in the town by name or address.
            </span>
          </label>
          <label className="field">
            <span>Place{eventForm.kind === 'venue_page' ? '' : ' (optional)'}</span>
            {eventForm.town ? (
              <ShopPicker
                selectedShop={eventForm.shop}
                onSelect={(shop) => setEventForm({ ...eventForm, shop })}
                townSlug={eventForm.town}
              />
            ) : (
              <span className="form-help">Choose a town first.</span>
            )}
          </label>
          <label className="field">
            <span>URL</span>
            <input
              type="url"
              value={eventForm.url}
              onChange={(event) => setEventForm({ ...eventForm, url: event.target.value })}
              placeholder="https://"
              required
            />
            <span className="form-help">
              An events page, a .ics calendar link, or an Eventbrite organizer page.
            </span>
          </label>
          <label className="field">
            <span>Label (optional)</span>
            <input
              value={eventForm.label}
              onChange={(event) => setEventForm({ ...eventForm, label: event.target.value })}
              placeholder="Library calendar"
            />
          </label>
          <label className="day-checks">
            <input
              type="checkbox"
              checked={eventForm.autoPublish}
              onChange={(event) => setEventForm({ ...eventForm, autoPublish: event.target.checked })}
            />
            <span>Publish new events without review</span>
          </label>
          <div className="form-actions">
            <button type="submit" className="button" disabled={submitting}>
              {submitting ? 'Adding…' : 'Add source'}
            </button>
            <button type="button" className="button button-secondary" onClick={() => setEventForm(null)}>
              Cancel
            </button>
          </div>
        </form>
      ) : null}

      {tab === 'news' && newsForm ? (
        <form className="stack-form" onSubmit={handleAddNewsSource}>
          <h2>New news feed</h2>
          {townSelect(newsForm.town, (town) => setNewsForm({ ...newsForm, town }))}
          <label className="field">
            <span>Name</span>
            <input
              value={newsForm.name}
              onChange={(event) => setNewsForm({ ...newsForm, name: event.target.value })}
              placeholder="City of Oak Park news"
              required
            />
          </label>
          <label className="field">
            <span>Feed URL</span>
            <input
              type="url"
              value={newsForm.feedUrl}
              onChange={(event) => setNewsForm({ ...newsForm, feedUrl: event.target.value })}
              placeholder="https://"
              required
            />
            <span className="form-help">An RSS or Atom feed.</span>
          </label>
          <label className="day-checks">
            <input
              type="checkbox"
              checked={newsForm.autoPublish}
              onChange={(event) => setNewsForm({ ...newsForm, autoPublish: event.target.checked })}
            />
            <span>Publish relevant items without review</span>
          </label>
          <div className="form-actions">
            <button type="submit" className="button" disabled={submitting}>
              {submitting ? 'Adding…' : 'Add feed'}
            </button>
            <button type="button" className="button button-secondary" onClick={() => setNewsForm(null)}>
              Cancel
            </button>
          </div>
        </form>
      ) : null}

      {tab === 'events' ? (
        !loading && visibleEventSources.length === 0 ? (
          <p className="hub-empty">No event sources yet.</p>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Source</th>
                  <th>Town</th>
                  <th>Kind</th>
                  <th>URL</th>
                  <th>Auto-publish</th>
                  <th>Active</th>
                  <th>Last checked</th>
                  <th>Status</th>
                  <th>Found</th>
                  <th>Failures</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {visibleEventSources.map((source) => (
                  <tr key={source.id}>
                    <td>{eventSourceLabel(source)}</td>
                    <td>{townName(eventSourceTown(source))}</td>
                    <td>{EVENT_SOURCE_KIND_LABELS[source.kind] ?? source.kind}</td>
                    <td className="url-cell">
                      <a href={source.url} target="_blank" rel="noopener noreferrer" title={source.url}>
                        {source.url}
                      </a>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="text-button"
                        onClick={() =>
                          runAction(
                            () => updateEventSource(source.id, { auto_publish: !source.auto_publish }),
                            'Failed to update source',
                          )
                        }
                      >
                        {source.auto_publish ? 'On' : 'Off'}
                      </button>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="text-button"
                        onClick={() =>
                          runAction(
                            () => updateEventSource(source.id, { active: !source.active }),
                            'Failed to update source',
                          )
                        }
                      >
                        {source.active ? 'On' : 'Off'}
                      </button>
                    </td>
                    <td>{formatRelativeTime(source.last_checked_at)}</td>
                    <td className="source-status" title={statusTitle(source.last_status, source.last_error)}>
                      {statusLabel(source.last_status)}
                    </td>
                    <td>{source.last_found_count ?? '—'}</td>
                    <td>{source.consecutive_failures}</td>
                    <td>
                      <span className="form-actions">
                        <button
                          type="button"
                          className="text-button"
                          disabled={syncingId === source.id || !source.active}
                          onClick={() => handleCheckEventSource(source)}
                        >
                          {syncingId === source.id ? 'Checking…' : 'Check now'}
                        </button>
                        <button
                          type="button"
                          className="text-button"
                          onClick={() => openDelete({ tab: 'events', source })}
                        >
                          Delete
                        </button>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : !loading && visibleNewsSources.length === 0 ? (
        <p className="hub-empty">No news feeds yet.</p>
      ) : (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Town</th>
                <th>Feed URL</th>
                <th>Auto-publish</th>
                <th>Active</th>
                <th>Last checked</th>
                <th>Status</th>
                <th>Added</th>
                <th>Failures</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {visibleNewsSources.map((source) => (
                <tr key={source.id}>
                  <td>{source.name}</td>
                  <td>{townName(source.town)}</td>
                  <td className="url-cell">
                    <a href={source.feed_url} target="_blank" rel="noopener noreferrer" title={source.feed_url}>
                      {source.feed_url}
                    </a>
                  </td>
                  <td>
                    <button
                      type="button"
                      className="text-button"
                      onClick={() =>
                        runAction(
                          () => updateNewsSource(source.id, { auto_publish: !source.auto_publish }),
                          'Failed to update feed',
                        )
                      }
                    >
                      {source.auto_publish ? 'On' : 'Off'}
                    </button>
                  </td>
                  <td>
                    <button
                      type="button"
                      className="text-button"
                      onClick={() =>
                        runAction(() => updateNewsSource(source.id, { active: !source.active }), 'Failed to update feed')
                      }
                    >
                      {source.active ? 'On' : 'Off'}
                    </button>
                  </td>
                  <td>{formatRelativeTime(source.last_checked_at)}</td>
                  <td className="source-status" title={statusTitle(source.last_status, source.last_error)}>
                    {statusLabel(source.last_status)}
                  </td>
                  <td>{source.last_found_count ?? '—'}</td>
                  <td>{source.consecutive_failures}</td>
                  <td>
                    <span className="form-actions">
                      <button
                        type="button"
                        className="text-button"
                        disabled={syncingId === source.id || !source.active}
                        onClick={() => handleCheckNewsSource(source)}
                      >
                        {syncingId === source.id ? 'Checking…' : 'Check now'}
                      </button>
                      <button
                        type="button"
                        className="text-button"
                        onClick={() => openDelete({ tab: 'news', source })}
                      >
                        Delete
                      </button>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {deleteTarget ? (
        <ConfirmDialog title="Delete this source?" onClose={closeDelete}>
          <p>
            <strong>
              {deleteTarget.tab === 'events' ? eventSourceLabel(deleteTarget.source) : deleteTarget.source.name}
            </strong>
          </p>
          <p className="form-help">
            {deleteTarget.tab === 'events' ? 'Events' : 'News items'} it already added will stay.
          </p>
          {deleteError ? <LiveAlert message={deleteError} /> : null}
          <div className="form-actions">
            <button type="button" className="button button-secondary" disabled={deleting} onClick={closeDelete}>
              Cancel
            </button>
            <button
              type="button"
              className="button button-destructive"
              disabled={deleting}
              onClick={handleDeleteConfirm}
            >
              {deleting ? 'Deleting…' : 'Delete'}
            </button>
          </div>
        </ConfirmDialog>
      ) : null}
    </section>
  )
}
