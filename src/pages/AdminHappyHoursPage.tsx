import { useEffect, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { AdminGate } from '../components/AdminGate'
import { AdminNav } from '../components/AdminNav'
import { LiveAlert, LiveStatus } from '../components/LiveMessage'
import { PageMeta } from '../components/PageMeta'
import { ShopPicker } from '../components/ShopPicker'
import { useAuth } from '../lib/auth'
import { HAPPY_HOUR_DAYS, timeInputValue } from '../lib/happyHourTime'
import {
  isHttpUrl,
  listAllHappyHours,
  markHappyHourVerified,
  recordErrorMessage,
  saveHappyHour,
  setHappyHourStatus,
  type HappyHour,
  type PublishStatus,
} from '../lib/hubContent'
import type { ShopTagOption } from '../lib/shops'
import { listTowns, type Town } from '../lib/towns'

const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

type FormState = {
  id: string | null
  town: string
  shop: ShopTagOption | null
  days: number[]
  start_time: string
  end_time: string
  deal: string
  notes: string
  source_url: string
  last_verified_at: string | null
  status: PublishStatus
}

function emptyForm(town: string): FormState {
  return {
    id: null,
    town,
    shop: null,
    days: [],
    start_time: '16:00',
    end_time: '18:00',
    deal: '',
    notes: '',
    source_url: '',
    last_verified_at: null,
    status: 'published',
  }
}

function formFromHour(hour: HappyHour): FormState {
  return {
    id: hour.id,
    town: hour.town,
    shop: hour.shop
      ? { id: hour.shop.id, name: hour.shop.name, city: null, state: null }
      : null,
    days: hour.days,
    start_time: timeInputValue(hour.start_time),
    end_time: timeInputValue(hour.end_time),
    deal: hour.deal,
    notes: hour.notes ?? '',
    source_url: hour.source_url ?? '',
    last_verified_at: hour.last_verified_at,
    status: hour.status,
  }
}

export function AdminHappyHoursPage() {
  return (
    <AdminGate>
      <HappyHourAdmin />
    </AdminGate>
  )
}

function HappyHourAdmin() {
  const { user } = useAuth()
  const [searchParams] = useSearchParams()
  const [towns, setTowns] = useState<Town[]>([])
  const [rows, setRows] = useState<HappyHour[]>([])
  const [form, setForm] = useState<FormState | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function reload() {
    const data = await listAllHappyHours()
    setRows(data)
  }

  useEffect(() => {
    let cancelled = false
    Promise.all([listTowns(), listAllHappyHours()])
      .then(([townRows, hourRows]) => {
        if (cancelled) return
        setTowns(townRows)
        setRows(hourRows)
        const preset = searchParams.get('town')
        if (preset) setForm(emptyForm(preset))
      })
      .catch((err) => {
        if (!cancelled) setError(recordErrorMessage(err, 'Failed to load happy hours'))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [searchParams])

  function toggleDay(day: number) {
    if (!form) return
    const days = form.days.includes(day)
      ? form.days.filter((value) => value !== day)
      : [...form.days, day].sort((a, b) => a - b)
    setForm({ ...form, days })
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!form) return
    if (!form.town) {
      setError('Choose a town.')
      return
    }
    if (!form.shop) {
      setError('Choose a place.')
      return
    }
    if (form.days.length === 0) {
      setError('Choose at least one day.')
      return
    }
    if (!form.deal.trim()) {
      setError('Add the deal.')
      return
    }
    const source = form.source_url.trim()
    if (source && !isHttpUrl(source)) {
      setError('Source URL must start with http:// or https://')
      return
    }

    setSaving(true)
    setError(null)
    try {
      await saveHappyHour(form.id, {
        town: form.town,
        shop_id: form.shop.id,
        days: form.days,
        start_time: form.start_time,
        end_time: form.end_time,
        deal: form.deal.trim(),
        notes: form.notes.trim() || null,
        source_url: source || null,
        last_verified_at: form.last_verified_at,
        status: form.status,
        created_by: user?.id ?? null,
      })
      setForm(null)
      await reload()
    } catch (err) {
      setError(recordErrorMessage(err, 'Failed to save happy hour'))
    } finally {
      setSaving(false)
    }
  }

  async function handleVerified() {
    if (!form) return
    const now = new Date().toISOString()
    setForm({ ...form, last_verified_at: now })
    if (!form.id) return
    try {
      const saved = await markHappyHourVerified(form.id)
      setForm((current) => (current ? { ...current, last_verified_at: saved } : current))
      await reload()
    } catch (err) {
      setError(recordErrorMessage(err, 'Failed to mark verified'))
    }
  }

  async function handleHide(row: HappyHour) {
    const next = row.status === 'hidden' ? 'published' : 'hidden'
    try {
      await setHappyHourStatus(row.id, next)
      await reload()
    } catch (err) {
      setError(recordErrorMessage(err, 'Failed to update status'))
    }
  }

  return (
    <section className="page">
      <PageMeta title="Happy hours | aroundd" description="Admin happy hours." path="/admin/happy-hours" noIndex />
      <AdminNav />
      <div className="hub-section-header">
        <h1>Happy hours</h1>
        <button type="button" className="button" onClick={() => setForm(emptyForm(towns[0]?.slug ?? ''))}>
          Add happy hour
        </button>
      </div>
      {loading ? <LiveStatus message="Loading happy hours…" /> : null}
      {error ? <LiveAlert message={error} /> : null}

      {form ? (
        <form className="stack-form" onSubmit={handleSubmit}>
          <h2>{form.id ? 'Edit happy hour' : 'New happy hour'}</h2>
          <label className="field">
            <span>Town</span>
            <select
              value={form.town}
              onChange={(event) => setForm({ ...form, town: event.target.value, shop: null })}
              required
            >
              <option value="">Choose a town</option>
              {towns.map((town) => (
                <option key={town.slug} value={town.slug}>
                  {town.name}
                </option>
              ))}
            </select>
          </label>
          <div className="field">
            <span>Place</span>
            {form.town ? (
              <ShopPicker
                townSlug={form.town}
                selectedShop={form.shop}
                onSelect={(shop) => setForm({ ...form, shop })}
                placeholder="Search places in this town"
              />
            ) : (
              <p className="form-help">Choose a town first.</p>
            )}
            {form.town ? (
              <p>
                <Link to={`/places/add?town=${form.town}`}>Add a new place</Link>
              </p>
            ) : null}
          </div>
          <fieldset className="field">
            <legend>Days</legend>
            <div className="day-checks">
              {HAPPY_HOUR_DAYS.map((day) => (
                <label key={day}>
                  <input
                    type="checkbox"
                    checked={form.days.includes(day)}
                    onChange={() => toggleDay(day)}
                  />
                  {DAY_LABELS[day]}
                </label>
              ))}
            </div>
          </fieldset>
          <label className="field">
            <span>Start time</span>
            <input
              type="time"
              value={form.start_time}
              onChange={(event) => setForm({ ...form, start_time: event.target.value })}
              required
            />
          </label>
          <label className="field">
            <span>End time</span>
            <input
              type="time"
              value={form.end_time}
              onChange={(event) => setForm({ ...form, end_time: event.target.value })}
              required
            />
          </label>
          <label className="field">
            <span>Deal</span>
            <input
              value={form.deal}
              onChange={(event) => setForm({ ...form, deal: event.target.value })}
              required
            />
          </label>
          <label className="field">
            <span>Notes</span>
            <textarea
              rows={3}
              value={form.notes}
              onChange={(event) => setForm({ ...form, notes: event.target.value })}
            />
          </label>
          <label className="field">
            <span>Source URL</span>
            <input
              value={form.source_url}
              onChange={(event) => setForm({ ...form, source_url: event.target.value })}
              placeholder="https://"
            />
          </label>
          <div>
            <button type="button" className="button button-secondary" onClick={handleVerified}>
              Verified today
            </button>
            {form.last_verified_at ? (
              <p className="form-help">
                Last verified {new Date(form.last_verified_at).toLocaleString()}
              </p>
            ) : null}
          </div>
          <div className="form-actions">
            <button type="submit" className="button" disabled={saving}>
              {saving ? 'Saving…' : 'Save'}
            </button>
            <button type="button" className="button button-secondary" onClick={() => setForm(null)}>
              Cancel
            </button>
          </div>
        </form>
      ) : null}

      <ul className="hub-list">
        {rows.map((row) => (
          <li key={row.id} className="hub-row">
            <h2>{row.shop?.name ?? 'Place'}</h2>
            <p>{row.deal}</p>
            <p className="hub-meta">
              {row.town}
              {row.status === 'hidden' ? ' · Hidden' : ''}
            </p>
            <p className="form-actions">
              <button type="button" className="text-button" onClick={() => setForm(formFromHour(row))}>
                Edit
              </button>
              <button type="button" className="text-button" onClick={() => handleHide(row)}>
                {row.status === 'hidden' ? 'Publish' : 'Hide'}
              </button>
            </p>
          </li>
        ))}
      </ul>
    </section>
  )
}
