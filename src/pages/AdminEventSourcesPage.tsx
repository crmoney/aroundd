import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { AdminNav } from '../components/AdminNav'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { ShopPicker } from '../components/ShopPicker'
import { LiveAlert, LiveStatus } from '../components/LiveMessage'
import { useAuth } from '../lib/auth'
import {
  createEventSource,
  deleteEventSource,
  getEventSources,
  setEventSourceActive,
  syncEventSourceNow,
  type SyncEventSourceSummary,
} from '../lib/eventSources'
import { formatRelativeTime } from '../lib/formatRelative'
import { supabase } from '../lib/supabase'
import type { ShopEventSourceWithShop } from '../lib/eventTypes'
import type { ShopTagOption } from '../lib/shops'
import { isAdminEmail } from '../lib/admin'

export function AdminEventSourcesPage() {
  const { user, loading: authLoading } = useAuth()
  const authorized = isAdminEmail(user?.email)

  const [sources, setSources] = useState<ShopEventSourceWithShop[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [shop, setShop] = useState<ShopTagOption | null>(null)
  const [url, setUrl] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<ShopEventSourceWithShop | null>(null)
  const [syncResult, setSyncResult] = useState<SyncEventSourceSummary | null>(null)
  const [syncingId, setSyncingId] = useState<string | null>(null)

  const loadSources = useCallback(() => {
    setLoading(true)
    setError(null)
    getEventSources()
      .then(setSources)
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Failed to load event sources')
      })
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    if (!authorized) return
    loadSources()
  }, [authorized, loadSources])

  async function handleAddSource(event: FormEvent) {
    event.preventDefault()
    if (!shop) {
      setActionError('Choose a place')
      return
    }
    const trimmedUrl = url.trim()
    if (!trimmedUrl.startsWith('http://') && !trimmedUrl.startsWith('https://')) {
      setActionError('URL must start with http:// or https://')
      return
    }

    setSubmitting(true)
    setActionError(null)
    try {
      await createEventSource(shop.id, trimmedUrl)
      setShop(null)
      setUrl('')
      loadSources()
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to add source')
    } finally {
      setSubmitting(false)
    }
  }

  async function handleToggleActive(source: ShopEventSourceWithShop) {
    setActionError(null)
    try {
      await setEventSourceActive(source.id, !source.active)
      loadSources()
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to update source')
    }
  }

  async function handleCheckNow(source: ShopEventSourceWithShop) {
    setActionError(null)
    setSyncResult(null)
    setSyncingId(source.id)
    try {
      const { data: sessionData } = await supabase.auth.getSession()
      const token = sessionData.session?.access_token
      if (!token) throw new Error('unauthorized')
      const summary = await syncEventSourceNow(source.id, token)
      setSyncResult(summary)
      loadSources()
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Sync failed')
    } finally {
      setSyncingId(null)
    }
  }

  async function handleDeleteConfirm() {
    if (!deleteTarget) return
    setActionError(null)
    try {
      await deleteEventSource(deleteTarget.id)
      setDeleteTarget(null)
      loadSources()
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to delete source')
    }
  }

  if (authLoading) {
    return (
      <section className="page admin-event-sources-page">
        <LiveStatus message="Checking sign-in status…" />
      </section>
    )
  }

  if (!authorized) {
    return (
      <section className="page admin-event-sources-page">
        <h1>Not authorized</h1>
      </section>
    )
  }

  return (
    <section className="page admin-event-sources-page">
      <AdminNav />
      <h1>Event sources</h1>
      <p className="lead">URLs checked nightly for new events at each place.</p>

      {loading ? <LiveStatus message="Loading sources…" /> : null}
      {error ? <LiveAlert message={error} /> : null}
      {actionError ? <LiveAlert message={actionError} /> : null}
      {syncResult ? (
        <p className="form-success" role="status">
          Sync finished: {syncResult.added} added, {syncResult.updated} updated,{' '}
          {syncResult.failedSources.length} failed.
        </p>
      ) : null}

      <form className="admin-event-source-form stack-form" onSubmit={handleAddSource}>
        <h2>Add source</h2>
        <label className="field">
          <span>Place</span>
          <ShopPicker selectedShop={shop} onSelect={setShop} />
        </label>
        <label className="field">
          <span>Events page URL</span>
          <input
            type="url"
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            placeholder="https://"
            required
          />
        </label>
        <button type="submit" className="button" disabled={submitting}>
          {submitting ? 'Adding…' : 'Add source'}
        </button>
      </form>

      <div className="admin-event-sources-table-wrap">
        <div className="admin-event-sources-table-scroll">
        <table className="admin-event-sources-table">
          <thead>
            <tr>
              <th>Place</th>
              <th>URL</th>
              <th>Active</th>
              <th>Last checked</th>
              <th>Status</th>
              <th>Found</th>
              <th>Failures</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {sources.map((source) => {
              const stale = source.consecutive_failures >= 3
              return (
                <tr
                  key={source.id}
                  className={stale ? 'admin-event-source-row-stale' : undefined}
                >
                  <td>{source.shop.name}</td>
                  <td className="url-cell">
                    <a
                      href={source.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={source.url}
                    >
                      {source.url}
                    </a>
                  </td>
                  <td>
                    <button
                      type="button"
                      className="text-button"
                      onClick={() => handleToggleActive(source)}
                    >
                      {source.active ? 'On' : 'Off'}
                    </button>
                  </td>
                  <td>{formatRelativeTime(source.last_checked_at)}</td>
                  <td>{source.last_status ?? '—'}</td>
                  <td>{source.last_found_count ?? '—'}</td>
                  <td>{source.consecutive_failures}</td>
                  <td className="admin-events-actions actions-cell">
                    <button
                      type="button"
                      className="text-button"
                      disabled={syncingId === source.id}
                      onClick={() => handleCheckNow(source)}
                    >
                      {syncingId === source.id ? 'Checking…' : 'Check now'}
                    </button>
                    <button
                      type="button"
                      className="text-button"
                      onClick={() => setDeleteTarget(source)}
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        </div>
      </div>

      {deleteTarget ? (
        <ConfirmDialog title="Delete this source?" onClose={() => setDeleteTarget(null)}>
          <p className="form-help">Stop syncing events from this URL?</p>
          <div className="form-actions">
            <button type="button" className="button button-destructive" onClick={handleDeleteConfirm}>
              Delete
            </button>
            <button type="button" className="button button-secondary" onClick={() => setDeleteTarget(null)}>
              Cancel
            </button>
          </div>
        </ConfirmDialog>
      ) : null}
    </section>
  )
}
