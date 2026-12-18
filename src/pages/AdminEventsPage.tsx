import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { AdminNav } from '../components/AdminNav'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { ShopPicker } from '../components/ShopPicker'
import { LiveAlert, LiveStatus } from '../components/LiveMessage'
import { useAuth } from '../lib/auth'
import {
  utcIsoToZonedParts,
  zonedLocalPartsToUtcIso,
  formatEventCardDateTime,
} from '../lib/eventDateTime'
import { timezoneFromShopState } from '../lib/eventTimezone'
import {
  createShopEvent,
  deleteShopEvent,
  formatPeopleInput,
  getAdminEvents,
  hideShopEvent,
  isValidEventUrl,
  parsePeopleInput,
  setShopEventStatus,
  unhideShopEvent,
  updateShopEvent,
} from '../lib/events'
import {
  SHOP_EVENT_TYPES,
  SHOP_EVENT_TYPE_LABELS,
  type ShopEventInput,
  type ShopEventStatus,
  type ShopEventType,
  type AdminShopEvent,
} from '../lib/eventTypes'
import {
  applyImportWithShopMatch,
  fetchImportEventFromUrl,
  importErrorMessage,
  type ApplyImportResult,
} from '../lib/eventImport'
import { supabase } from '../lib/supabase'
import type { ShopTagOption } from '../lib/shops'
import { isAdminEmail } from '../lib/admin'
const DESCRIPTION_MAX = 1000

type FormMode =
  | { kind: 'closed' }
  | { kind: 'create' }
  | { kind: 'edit'; eventId: string }
  | { kind: 'duplicate'; source: AdminShopEvent }

const STATUS_LABELS: Record<ShopEventStatus, string> = {
  published: 'Published',
  pending: 'Waiting for review',
  cancelled: 'Cancelled',
  hidden: 'Hidden',
}

function eventPlaceLabel(event: AdminShopEvent): string {
  return event.shop?.name ?? event.venue_name ?? '—'
}

type FormState = {
  shop: ShopTagOption | null
  /** Venue text from a town-wide source when no place is attached. */
  venueName: string | null
  title: string
  event_type: ShopEventType
  peopleText: string
  date: string
  startTime: string
  endTime: string
  timezone: string
  is_free: boolean
  price_text: string
  event_url: string
  description: string
  status: ShopEventStatus
}

function emptyForm(): FormState {
  return {
    shop: null,
    venueName: null,
    title: '',
    event_type: 'other',
    peopleText: '',
    date: '',
    startTime: '',
    endTime: '',
    timezone: 'America/New_York',
    is_free: true,
    price_text: '',
    event_url: '',
    description: '',
    status: 'published',
  }
}

function formFromEvent(event: AdminShopEvent, omitDate = false): FormState {
  const parts = utcIsoToZonedParts(event.starts_at, event.timezone)
  const endParts = event.ends_at
    ? utcIsoToZonedParts(event.ends_at, event.timezone)
    : { time: '' }

  return {
    shop: event.shop
      ? {
          id: event.shop.id,
          name: event.shop.name,
          city: event.shop.city,
          state: event.shop.state,
        }
      : null,
    venueName: event.shop ? null : event.venue_name,
    title: event.title,
    event_type: (SHOP_EVENT_TYPES as readonly string[]).includes(event.event_type)
      ? event.event_type
      : 'other',
    peopleText: formatPeopleInput(event.people),
    date: omitDate ? '' : parts.date,
    startTime: omitDate ? '' : parts.time,
    endTime: omitDate ? '' : endParts.time,
    timezone: event.timezone,
    is_free: event.is_free,
    price_text: event.price_text ?? '',
    event_url: event.event_url ?? '',
    description: event.description ?? '',
    status: event.status,
  }
}

function buildInput(form: FormState): ShopEventInput {
  if (!form.shop && !form.venueName) throw new Error('Choose a place')
  if (!form.date || !form.startTime) throw new Error('Date and start time are required')
  if (!form.title.trim()) throw new Error('Title is required')

  const eventUrl = form.event_url.trim()
  if (eventUrl && !isValidEventUrl(eventUrl)) {
    throw new Error('Event link must start with http:// or https://')
  }

  if (!form.is_free && !form.price_text.trim()) {
    throw new Error('Enter price text or mark the event as free')
  }

  const starts_at = zonedLocalPartsToUtcIso(form.date, form.startTime, form.timezone)
  const ends_at =
    form.endTime.trim().length > 0
      ? zonedLocalPartsToUtcIso(form.date, form.endTime, form.timezone)
      : null

  if (ends_at && new Date(ends_at).getTime() < new Date(starts_at).getTime()) {
    throw new Error('End time must be after start time')
  }

  return {
    shop_id: form.shop?.id ?? null,
    title: form.title.trim(),
    event_type: form.event_type,
    people: parsePeopleInput(form.peopleText),
    starts_at,
    ends_at,
    timezone: form.timezone.trim(),
    is_free: form.is_free,
    price_text: form.is_free ? null : form.price_text.trim(),
    event_url: eventUrl || null,
    description: form.description.trim() || null,
    status: form.status,
  }
}

export function AdminEventsPage() {
  const { user, loading: authLoading } = useAuth()
  const authorized = isAdminEmail(user?.email)

  const [searchParams] = useSearchParams()
  const [openedEditId, setOpenedEditId] = useState<string | null>(null)
  const [events, setEvents] = useState<AdminShopEvent[]>([])
  const [loadedAt, setLoadedAt] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [formMode, setFormMode] = useState<FormMode>({ kind: 'closed' })
  const [form, setForm] = useState<FormState>(emptyForm())
  const [submitting, setSubmitting] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<AdminShopEvent | null>(null)
  const [importUrl, setImportUrl] = useState('')
  const [importLoading, setImportLoading] = useState(false)
  const [importSummary, setImportSummary] = useState<ApplyImportResult | null>(null)
  const [importWarning, setImportWarning] = useState<string | null>(null)
  const [sourceFilter, setSourceFilter] = useState<'all' | 'auto' | 'pending'>('all')

  const applyEvents = useCallback((rows: AdminShopEvent[]) => {
    setEvents(rows)
    setLoadedAt(Date.now())
    setError(null)
  }, [])

  async function loadEvents() {
    try {
      applyEvents(await getAdminEvents())
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load events')
    }
  }

  useEffect(() => {
    if (!authorized) return
    let cancelled = false
    getAdminEvents()
      .then((rows) => {
        if (!cancelled) applyEvents(rows)
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load events')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [authorized, applyEvents])

  const editId = searchParams.get('edit')
  if (editId && editId !== openedEditId) {
    const editTarget = events.find((event) => event.id === editId)
    if (editTarget) {
      setOpenedEditId(editId)
      setForm(formFromEvent(editTarget))
      setFormMode({ kind: 'edit', eventId: editTarget.id })
    }
  }

  const filteredEvents = useMemo(() => {
    if (sourceFilter === 'auto') {
      return events.filter((event) => event.source === 'auto')
    }
    if (sourceFilter === 'pending') {
      return events.filter((event) => event.status === 'pending')
    }
    return events
  }, [events, sourceFilter])

  const { upcoming, past } = useMemo(() => {
    const now = loadedAt
    const up: AdminShopEvent[] = []
    const old: AdminShopEvent[] = []
    for (const event of filteredEvents) {
      const end = event.ends_at
        ? new Date(event.ends_at).getTime()
        : new Date(event.starts_at).getTime()
      if (end >= now) {
        up.push(event)
      } else {
        old.push(event)
      }
    }
    up.sort((a, b) => a.starts_at.localeCompare(b.starts_at))
    old.sort((a, b) => b.starts_at.localeCompare(a.starts_at))
    return { upcoming: up, past: old }
  }, [filteredEvents, loadedAt])

  function openCreate() {
    setForm(emptyForm())
    setFormMode({ kind: 'create' })
    setActionError(null)
    setImportUrl('')
    setImportSummary(null)
    setImportWarning(null)
  }

  function openEdit(event: AdminShopEvent) {
    setForm(formFromEvent(event))
    setFormMode({ kind: 'edit', eventId: event.id })
    setActionError(null)
    setImportUrl('')
    setImportSummary(null)
    setImportWarning(null)
  }

  function openDuplicate(event: AdminShopEvent) {
    setForm({ ...formFromEvent(event, true), venueName: null, status: 'published' })
    setFormMode({ kind: 'duplicate', source: event })
    setActionError(null)
    setImportUrl('')
    setImportSummary(null)
    setImportWarning(null)
  }

  async function handleFillFromLink() {
    const url = importUrl.trim()
    if (!url) return

    setImportLoading(true)
    setActionError(null)
    setImportSummary(null)
    setImportWarning(null)

    try {
      const { data: sessionData } = await supabase.auth.getSession()
      const token = sessionData.session?.access_token
      if (!token) {
        throw new Error('unauthorized')
      }

      const payload = await fetchImportEventFromUrl(url, token)
      if (payload.no_event_data) {
        setImportWarning(
          'No structured event data on that page — only partial fields were filled.',
        )
      }

      const applied = await applyImportWithShopMatch(payload, form.timezone)
      setForm((current) => ({
        ...current,
        ...applied.formPatch,
        shop: applied.formPatch.shop ?? current.shop,
      }))
      setImportSummary(applied)
      if (payload.url) {
        setImportUrl(payload.url)
      }
    } catch (err) {
      const code = err instanceof Error ? err.message : 'fetch_failed'
      setActionError(importErrorMessage(code))
    } finally {
      setImportLoading(false)
    }
  }

  const showImportTools =
    formMode.kind === 'create' || formMode.kind === 'duplicate'

  async function handleSubmit(submitEvent: FormEvent) {
    submitEvent.preventDefault()
    if (!user) return

    setSubmitting(true)
    setActionError(null)

    try {
      if (formMode.kind !== 'edit' && !form.shop) throw new Error('Choose a place')
      const input = buildInput(form)
      if (formMode.kind === 'edit') {
        const existing = events.find((event) => event.id === formMode.eventId)
        await updateShopEvent(formMode.eventId, input, {
          markEditedManually: existing?.source === 'auto',
        })
      } else {
        await createShopEvent(input, user.id, {
          source:
            formMode.kind === 'create' && importSummary ? 'link_import' : 'manual',
        })
      }
      setFormMode({ kind: 'closed' })
      loadEvents()
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to save event')
    } finally {
      setSubmitting(false)
    }
  }

  async function handleToggleStatus(event: AdminShopEvent) {
    if (event.status === 'hidden') return
    setActionError(null)
    try {
      await setShopEventStatus(
        event.id,
        event.status === 'published' ? 'cancelled' : 'published',
      )
      void loadEvents()
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to update status')
    }
  }

  async function handleApprove(event: AdminShopEvent) {
    setActionError(null)
    try {
      await setShopEventStatus(event.id, 'published')
      loadEvents()
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to update status')
    }
  }

  async function handleHide(event: AdminShopEvent) {
    setActionError(null)
    try {
      await hideShopEvent(event.id)
      loadEvents()
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to hide event')
    }
  }

  async function handleUnhide(event: AdminShopEvent) {
    setActionError(null)
    try {
      await unhideShopEvent(event.id)
      loadEvents()
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to unhide event')
    }
  }

  async function handleDeleteConfirm() {
    if (!deleteTarget) return
    setActionError(null)
    try {
      await deleteShopEvent(deleteTarget.id)
      setDeleteTarget(null)
      loadEvents()
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to delete event')
    }
  }

  if (authLoading) {
    return (
      <section className="page admin-events-page">
        <LiveStatus message="Checking sign-in status…" />
      </section>
    )
  }

  if (!authorized) {
    return (
      <section className="page admin-events-page">
        <h1>Not authorized</h1>
        <p className="lead">You do not have access to this page.</p>
      </section>
    )
  }

  const formOpen = formMode.kind !== 'closed'

  return (
    <section className="page admin-events-page">
      <AdminNav />
      <div className="hub-section-header">
        <h1>Events</h1>
        <button type="button" className="button" onClick={openCreate}>
          Add event
        </button>
      </div>
      <p>
        <Link to="/admin/sources">Sources</Link> · <Link to="/admin/review">Review queue</Link>
      </p>

      {loading ? <LiveStatus message="Loading events…" /> : null}
      {error ? <LiveAlert message={error} /> : null}
      {actionError ? <LiveAlert message={actionError} /> : null}

      <div className="admin-events-filters">
        <label className="field">
          <span>Show</span>
          <select
            value={sourceFilter}
            onChange={(event) => {
              const value = event.target.value
              setSourceFilter(value === 'auto' || value === 'pending' ? value : 'all')
            }}
          >
            <option value="all">All events</option>
            <option value="auto">Auto-synced only</option>
            <option value="pending">Waiting for review</option>
          </select>
        </label>
      </div>

      {formOpen ? (
        <form className="admin-event-form stack-form" onSubmit={handleSubmit}>
          <h2>
            {formMode.kind === 'edit'
              ? 'Edit event'
              : formMode.kind === 'duplicate'
                ? 'Duplicate event'
                : 'New event'}
          </h2>

          {showImportTools ? (
            <div className="admin-event-import">
              <label className="field">
                <span>Paste event link</span>
                <div className="admin-event-import-row">
                  <input
                    type="url"
                    value={importUrl}
                    onChange={(event) => setImportUrl(event.target.value)}
                    placeholder="https://"
                  />
                  <button
                    type="button"
                    className="button button-secondary"
                    disabled={importLoading || !importUrl.trim()}
                    onClick={handleFillFromLink}
                  >
                    {importLoading ? 'Importing…' : 'Fill from link'}
                  </button>
                </div>
              </label>
              {importWarning ? (
                <p className="form-help admin-event-import-warning">{importWarning}</p>
              ) : null}
              {importSummary ? (
                <div className="admin-event-import-summary">
                  {importSummary.matchedShop ? (
                    <p className="form-help">
                      Matched: {importSummary.matchedShop.name},{' '}
                      {importSummary.matchedShop.city} — change below if needed
                    </p>
                  ) : importSummary.locationHint ? (
                    <p className="form-help">
                      Location from page: {importSummary.locationHint} — pick a place below
                    </p>
                  ) : null}
                  <p className="form-help">
                    Filled: {importSummary.filled.length ? importSummary.filled.join(', ') : '—'}
                    {importSummary.missing.length
                      ? ` · Still needed: ${importSummary.missing.join(', ')}`
                      : null}
                  </p>
                </div>
              ) : null}
            </div>
          ) : null}

          <label className="field">
            <span>Place</span>
            {!form.shop && form.venueName ? (
              <span className="form-help">
                Venue from the source: {form.venueName}. Pick a place to attach it, or leave it as is.
              </span>
            ) : null}
            <ShopPicker
            selectedShop={form.shop}
            onSelect={(shop) => {
              setForm((current) => ({
                ...current,
                shop,
                timezone: shop?.state
                  ? timezoneFromShopState(shop.state)
                  : current.timezone,
              }))
            }}
          />
          </label>

          <label className="field">
            <span>Title</span>
            <input
              value={form.title}
              onChange={(event) => setForm({ ...form, title: event.target.value })}
              required
            />
            <span className="form-help">
              Skip labels like &ldquo;Live music&rdquo; — the type is shown separately.
            </span>
          </label>

          <label className="field">
            <span>Type</span>
            <select
              value={form.event_type}
              onChange={(event) =>
                setForm({ ...form, event_type: event.target.value as ShopEventType })
              }
            >
              {SHOP_EVENT_TYPES.map((type) => (
                <option key={type} value={type}>
                  {SHOP_EVENT_TYPE_LABELS[type]}
                </option>
              ))}
            </select>
          </label>

          <label className="field">
            <span>People (comma-separated, max 10)</span>
            <input
              value={form.peopleText}
              onChange={(event) => setForm({ ...form, peopleText: event.target.value })}
              placeholder="Performer, host, etc."
            />
          </label>

          <div className="admin-event-form-row">
            <label className="field">
              <span>Date</span>
              <input
                type="date"
                value={form.date}
                onChange={(event) => setForm({ ...form, date: event.target.value })}
                required
              />
            </label>
            <label className="field">
              <span>Start time</span>
              <input
                type="time"
                value={form.startTime}
                onChange={(event) => setForm({ ...form, startTime: event.target.value })}
                required
              />
            </label>
            <label className="field">
              <span>End time (optional)</span>
              <input
                type="time"
                value={form.endTime}
                onChange={(event) => setForm({ ...form, endTime: event.target.value })}
              />
            </label>
          </div>

          <label className="field">
            <span>Timezone (IANA)</span>
            <input
              value={form.timezone}
              onChange={(event) => setForm({ ...form, timezone: event.target.value })}
              required
            />
          </label>

          <label className="field admin-event-form-checkbox">
            <input
              type="checkbox"
              checked={form.is_free}
              onChange={(event) => setForm({ ...form, is_free: event.target.checked })}
            />
            <span>Free</span>
          </label>

          {!form.is_free ? (
            <label className="field">
              <span>Price text</span>
              <input
                value={form.price_text}
                onChange={(event) => setForm({ ...form, price_text: event.target.value })}
              />
            </label>
          ) : null}

          <label className="field">
            <span>Event link</span>
            <input
              type="url"
              value={form.event_url}
              onChange={(event) => setForm({ ...form, event_url: event.target.value })}
              placeholder="https://"
            />
          </label>

          <label className="field">
            <span>Description (optional)</span>
            <textarea
              value={form.description}
              maxLength={DESCRIPTION_MAX}
              rows={4}
              onChange={(event) => setForm({ ...form, description: event.target.value })}
            />
            <span className="form-help">
              In your own words. Don&apos;t paste the place&apos;s description.
            </span>
          </label>

          <label className="field">
            <span>Status</span>
            <select
              value={form.status}
              onChange={(event) =>
                setForm({ ...form, status: event.target.value as ShopEventStatus })
              }
            >
              <option value="published">Published</option>
              <option value="pending">Waiting for review</option>
              <option value="cancelled">Cancelled</option>
              {form.status === 'hidden' ? <option value="hidden">Hidden</option> : null}
            </select>
          </label>

          <div className="form-actions">
            <button type="submit" className="button" disabled={submitting}>
              {submitting ? 'Saving…' : 'Save event'}
            </button>
            <button
              type="button"
              className="button button-secondary"
              disabled={submitting}
              onClick={() => setFormMode({ kind: 'closed' })}
            >
              Cancel
            </button>
          </div>
        </form>
      ) : null}

      <AdminEventsTable
        title="Upcoming"
        events={upcoming}
        onEdit={openEdit}
        onDuplicate={openDuplicate}
        onToggleStatus={handleToggleStatus}
        onApprove={handleApprove}
        onHide={handleHide}
        onUnhide={handleUnhide}
        onDelete={setDeleteTarget}
      />
      <AdminEventsTable
        title="Past"
        events={past}
        onEdit={openEdit}
        onDuplicate={openDuplicate}
        onToggleStatus={handleToggleStatus}
        onApprove={handleApprove}
        onHide={handleHide}
        onUnhide={handleUnhide}
        onDelete={setDeleteTarget}
      />

      {deleteTarget ? (
        <ConfirmDialog title="Delete this event?" onClose={() => setDeleteTarget(null)}>
          <p className="form-help">
            Delete &ldquo;{deleteTarget.title}&rdquo; permanently? This cannot be undone.
          </p>
          <div className="form-actions">
            <button type="button" className="button button-destructive" onClick={handleDeleteConfirm}>
              Delete
            </button>
            <button
              type="button"
              className="button button-secondary"
              onClick={() => setDeleteTarget(null)}
            >
              Cancel
            </button>
          </div>
        </ConfirmDialog>
      ) : null}
    </section>
  )
}

type AdminEventsTableProps = {
  title: string
  events: AdminShopEvent[]
  onEdit: (event: AdminShopEvent) => void
  onDuplicate: (event: AdminShopEvent) => void
  onToggleStatus: (event: AdminShopEvent) => void
  onApprove: (event: AdminShopEvent) => void
  onHide: (event: AdminShopEvent) => void
  onUnhide: (event: AdminShopEvent) => void
  onDelete: (event: AdminShopEvent) => void
}

function AdminEventsTable({
  title,
  events,
  onEdit,
  onDuplicate,
  onToggleStatus,
  onApprove,
  onHide,
  onUnhide,
  onDelete,
}: AdminEventsTableProps) {
  if (events.length === 0) return null

  return (
    <div className="admin-events-table-wrap">
      <h2>{title}</h2>
      <div className="admin-events-table-scroll">
        <table className="admin-events-table">
          <thead>
            <tr>
              <th>When</th>
              <th>Title</th>
              <th>Place</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {events.map((event) => (
              <tr
                key={event.id}
                className={event.status === 'hidden' ? 'admin-events-row-hidden' : undefined}
              >
                <td>{formatEventCardDateTime(event.starts_at, event.timezone)}</td>
                <td>
                  {event.title}
                  {event.source === 'auto' ? (
                    <span className="admin-event-auto-badge">Auto</span>
                  ) : null}
                </td>
                <td>{eventPlaceLabel(event)}</td>
                <td>{STATUS_LABELS[event.status] ?? event.status}</td>
                <td className="admin-events-actions actions-cell">
                  <button type="button" className="text-button" onClick={() => onEdit(event)}>
                    Edit
                  </button>
                  <button type="button" className="text-button" onClick={() => onDuplicate(event)}>
                    Duplicate
                  </button>
                  {event.status === 'hidden' ? (
                    <button type="button" className="text-button" onClick={() => onUnhide(event)}>
                      Unhide
                    </button>
                  ) : event.status === 'pending' ? (
                    <>
                      <button type="button" className="text-button" onClick={() => onApprove(event)}>
                        Approve
                      </button>
                      <button type="button" className="text-button" onClick={() => onHide(event)}>
                        Hide
                      </button>
                    </>
                  ) : (
                    <>
                      <button type="button" className="text-button" onClick={() => onHide(event)}>
                        Hide
                      </button>
                      <button
                        type="button"
                        className="text-button"
                        onClick={() => onToggleStatus(event)}
                      >
                        {event.status === 'published' ? 'Cancel' : 'Restore'}
                      </button>
                    </>
                  )}
                  <button type="button" className="text-button" onClick={() => onDelete(event)}>
                    Delete
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
