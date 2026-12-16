import { useMemo, useState } from 'react'
import { AdminNav } from '../components/AdminNav'
import { LiveAlert, LiveStatus } from '../components/LiveMessage'
import { useAuth } from '../lib/auth'
import { formatEventListTime } from '../lib/eventDateTime'
import { getPublicEvents } from '../lib/events'
import { METRO_AREAS, getMetroAreaBySlug } from '../lib/metroAreas'
import { eventCitySlug } from '../lib/eventCity'
import type { ShopEventWithShop } from '../lib/eventTypes'

const ADMIN_EMAIL = 'hello@createmoney.co'

function mondayStart(d: Date): Date {
  const copy = new Date(d)
  const day = copy.getDay()
  const diff = day === 0 ? -6 : 1 - day
  copy.setDate(copy.getDate() + diff)
  copy.setHours(0, 0, 0, 0)
  return copy
}

function sundayEnd(monday: Date): Date {
  const end = new Date(monday)
  end.setDate(monday.getDate() + 6)
  end.setHours(23, 59, 59, 999)
  return end
}

function defaultRange(): { start: string; end: string } {
  const mon = mondayStart(new Date())
  const sun = sundayEnd(mon)
  return {
    start: mon.toISOString().slice(0, 10),
    end: sun.toISOString().slice(0, 10),
  }
}

function eventInRange(event: ShopEventWithShop, start: Date, end: Date): boolean {
  const t = new Date(event.starts_at).getTime()
  return t >= start.getTime() && t <= end.getTime()
}

function shouldPreTick(event: ShopEventWithShop): boolean {
  if (event.people.some(Boolean)) return true
  return (
    event.event_type === 'author_event' ||
    event.event_type === 'live_music' ||
    event.event_type === 'listening_party'
  )
}

export function AdminWeeklyPostPage() {
  const { user, loading: authLoading } = useAuth()
  const isAdmin = user?.email?.toLowerCase() === ADMIN_EMAIL
  const defaults = useMemo(() => defaultRange(), [])

  const [areaKind, setAreaKind] = useState<'metro' | 'city'>('metro')
  const [metroSlug, setMetroSlug] = useState(METRO_AREAS[0]?.slug ?? '')
  const [city, setCity] = useState('')
  const [state, setState] = useState('')
  const [rangeStart, setRangeStart] = useState(defaults.start)
  const [rangeEnd, setRangeEnd] = useState(defaults.end)
  const [events, setEvents] = useState<ShopEventWithShop[]>([])
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  async function loadEvents() {
    setLoading(true)
    setError(null)
    try {
      const rows =
        areaKind === 'metro'
          ? await getPublicEvents({
              areaSlug: metroSlug,
              limit: 100,
              dateRange: '30days',
            })
          : await getPublicEvents({
              citySlug: eventCitySlug(city, state),
              limit: 100,
              dateRange: '30days',
            })

      const start = new Date(`${rangeStart}T00:00:00`)
      const end = new Date(`${rangeEnd}T23:59:59`)
      const filtered = rows.filter((event) => eventInRange(event, start, end))
      setEvents(filtered)
      const pre = new Set<string>()
      for (const event of filtered) {
        if (shouldPreTick(event) && pre.size < 8) pre.add(event.id)
      }
      setSelected(pre)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load events')
    } finally {
      setLoading(false)
    }
  }

  function toggle(id: string) {
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else if (next.size < 8) next.add(id)
      return next
    })
  }

  const caption = useMemo(() => {
    const metro = getMetroAreaBySlug(metroSlug)
    const areaLabel =
      areaKind === 'metro'
        ? metro?.name ?? 'your area'
        : `${city.trim()}${state.trim() ? `, ${state.trim().toUpperCase()}` : ''}`
    const picked = events.filter((event) => selected.has(event.id))
    const lines = picked.map((event) => {
      const day = formatEventListTime(event.starts_at, event.ends_at, event.timezone)
      return `${day} · ${event.title} · ${event.shop.name}`
    })
    const areaPath =
      areaKind === 'metro' && metro
        ? `attyc.co/events/area/${metro.slug}`
        : 'attyc.co/events'
    return [
      `This week at indie bookstores & record shops in ${areaLabel}`,
      ...lines,
      `Full list + more cities at ${areaPath}`,
    ].join('\n')
  }, [areaKind, metroSlug, city, state, events, selected])

  async function copyCaption() {
    await navigator.clipboard.writeText(caption)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  if (authLoading) {
    return (
      <section className="page admin-page">
        <LiveStatus message="Loading…" />
      </section>
    )
  }

  if (!isAdmin) {
    return (
      <section className="page admin-page">
        <h1>Admin</h1>
        <LiveAlert message="You don’t have access to this page." />
      </section>
    )
  }

  return (
    <section className="page admin-page admin-weekly-post">
      <AdminNav />
      <h1>Weekly post helper</h1>
      <p className="lead">Build an Instagram caption from upcoming events (pick 5–8).</p>

      <div className="admin-weekly-post-filters">
        <label className="field">
          <span>Area type</span>
          <select value={areaKind} onChange={(event) => setAreaKind(event.target.value as 'metro' | 'city')}>
            <option value="metro">Metro area</option>
            <option value="city">City + state</option>
          </select>
        </label>

        {areaKind === 'metro' ? (
          <label className="field">
            <span>Metro</span>
            <select value={metroSlug} onChange={(event) => setMetroSlug(event.target.value)}>
              {METRO_AREAS.map((area) => (
                <option key={area.slug} value={area.slug}>
                  {area.name}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <>
            <label className="field">
              <span>City</span>
              <input value={city} onChange={(event) => setCity(event.target.value)} />
            </label>
            <label className="field">
              <span>State</span>
              <input value={state} onChange={(event) => setState(event.target.value)} maxLength={2} />
            </label>
          </>
        )}

        <label className="field">
          <span>From</span>
          <input type="date" value={rangeStart} onChange={(event) => setRangeStart(event.target.value)} />
        </label>
        <label className="field">
          <span>To</span>
          <input type="date" value={rangeEnd} onChange={(event) => setRangeEnd(event.target.value)} />
        </label>

        <button type="button" className="button" disabled={loading} onClick={() => void loadEvents()}>
          {loading ? 'Loading…' : 'Load events'}
        </button>
      </div>

      {error ? <LiveAlert message={error} /> : null}

      {events.length > 0 ? (
        <ul className="admin-weekly-post-list">
          {events.map((event) => (
            <li key={event.id}>
              <label className="admin-weekly-post-item">
                <input
                  type="checkbox"
                  checked={selected.has(event.id)}
                  onChange={() => toggle(event.id)}
                />
                <span>
                  {formatEventListTime(event.starts_at, event.ends_at, event.timezone)} · {event.title} ·{' '}
                  {event.shop.name}
                </span>
              </label>
            </li>
          ))}
        </ul>
      ) : null}

      {selected.size > 0 ? (
        <div className="admin-weekly-post-output">
          <h2>Caption</h2>
          <textarea readOnly rows={12} value={caption} className="admin-weekly-post-textarea" />
          <button type="button" className="button" onClick={() => void copyCaption()}>
            {copied ? 'Copied!' : 'Copy caption'}
          </button>
        </div>
      ) : null}
    </section>
  )
}
