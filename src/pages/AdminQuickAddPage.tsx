import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { AdminGate } from '../components/AdminGate'
import { AdminNav } from '../components/AdminNav'
import { LiveAlert, LiveStatus } from '../components/LiveMessage'
import { PageMeta } from '../components/PageMeta'
import { ShopPicker } from '../components/ShopPicker'
import { useAuth } from '../lib/auth'
import { zonedLocalPartsToUtcIso } from '../lib/eventDateTime'
import {
  SHOP_EVENT_TYPES,
  SHOP_EVENT_TYPE_LABELS,
  type ShopEventType,
} from '../lib/eventTypes'
import { createShopEvent, isValidEventUrl, parsePeopleInput } from '../lib/events'
import { HAPPY_HOUR_DAYS } from '../lib/happyHourTime'
import {
  GROUP_CATEGORIES,
  GROUP_CATEGORY_LABELS,
  JOIN_PLATFORMS,
  JOIN_PLATFORM_LABELS,
  NEWS_CATEGORIES,
  NEWS_CATEGORY_LABELS,
  isHttpUrl,
  recordErrorMessage,
  saveGroup,
  saveHappyHour,
  saveNews,
  type GroupCategory,
  type JoinPlatform,
  type NewsCategory,
} from '../lib/hubContent'
import {
  blankReview,
  clearQuickAddDraft,
  findQuickAddDuplicates,
  placeNamesMatch,
  readQuickAddDraft,
  requestQuickAddExtract,
  reviewFromDraft,
  writeQuickAddDraft,
  type QuickAddConfidence,
  type QuickAddKind,
  type QuickAddMode,
  type QuickAddReview,
} from '../lib/quickAdd'
import { searchPlacesInTown, getShopById, type ShopTagOption } from '../lib/shops'
import { supabase } from '../lib/supabase'
import { listTowns, type Town } from '../lib/towns'

const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const KIND_LABELS: Record<QuickAddKind, string> = {
  event: 'Event',
  news: 'News',
  happy_hour: 'Happy hour',
  group: 'Group',
}
const IMAGE_TYPES: Record<string, string> = {
  'image/png': 'image/png',
  'image/jpeg': 'image/jpeg',
  'image/webp': 'image/webp',
}
const MAX_IMAGE_BYTES = 5 * 1024 * 1024

function fileToPayload(file: File): Promise<{ mediaType: string; data: string }> {
  const mediaType = IMAGE_TYPES[file.type]
  if (!mediaType) return Promise.reject(new Error('Upload a PNG, JPG, or WebP image.'))
  if (file.size > MAX_IMAGE_BYTES) return Promise.reject(new Error('Images must be 5 MB or smaller.'))
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : ''
      const data = result.split(',')[1] ?? ''
      if (!data) {
        reject(new Error('That image could not be read.'))
        return
      }
      resolve({ mediaType, data })
    }
    reader.onerror = () => reject(new Error('That image could not be read.'))
    reader.readAsDataURL(file)
  })
}

export function AdminQuickAddPage() {
  return (
    <AdminGate>
      <QuickAdd />
    </AdminGate>
  )
}

function QuickAdd() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const [towns, setTowns] = useState<Town[]>([])
  const [townSlug, setTownSlug] = useState('')
  const [mode, setMode] = useState<QuickAddMode>('link')
  const [url, setUrl] = useState('')
  const [text, setText] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [reading, setReading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [form, setForm] = useState<QuickAddReview | null>(null)
  const [sourceUrl, setSourceUrl] = useState<string | null>(null)
  const [confidence, setConfidence] = useState<QuickAddConfidence | null>(null)
  const [missing, setMissing] = useState<string[]>([])
  const [duplicates, setDuplicates] = useState<string[]>([])
  const [venueChoices, setVenueChoices] = useState<ShopTagOption[]>([])
  const [saved, setSaved] = useState(false)
  const [townsReady, setTownsReady] = useState(false)

  const town = towns.find((item) => item.slug === townSlug) ?? null

  useEffect(() => {
    let cancelled = false
    listTowns()
      .then((rows) => {
        if (!cancelled) setTowns(rows)
      })
      .catch((err) => {
        if (!cancelled) setError(recordErrorMessage(err, 'Failed to load towns'))
      })
      .finally(() => {
        if (cancelled) return
        setTownsReady(true)
        const stored = readQuickAddDraft()
        if (!stored) return
        setTownSlug(stored.townSlug)
        setForm(stored.form)
        setSourceUrl(stored.sourceUrl)
        setConfidence(stored.confidence)
        setMissing(stored.missing)
      })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!townsReady) return
    const stored = readQuickAddDraft()
    const placeId = searchParams.get('place')
    if (!stored || !placeId || (stored.form.kind !== 'event' && stored.form.kind !== 'happy_hour')) return
    let cancelled = false
    getShopById(placeId)
      .then((shop) => {
        if (cancelled || !shop || shop.is_archived) return
        const option = { id: shop.id, name: shop.name, city: shop.city, state: shop.state }
        setForm((current) => {
          if (!current || (current.kind !== 'event' && current.kind !== 'happy_hour')) return current
          return { ...current, shop: option }
        })
      })
      .catch(() => {
        if (!cancelled) setError('The new place could not be selected. Search for it below.')
      })
    return () => {
      cancelled = true
    }
  }, [townsReady, searchParams])

  const venueName = form && (form.kind === 'event' || form.kind === 'happy_hour') ? form.venueName : ''
  const venueShopId = form && (form.kind === 'event' || form.kind === 'happy_hour') ? (form.shop?.id ?? '') : 'none'

  useEffect(() => {
    if (!venueName.trim() || venueShopId !== '' || !townSlug) return
    let cancelled = false
    searchPlacesInTown(townSlug, venueName, 8)
      .then((rows) => {
        if (cancelled) return
        setVenueChoices(rows)
        const exact = rows.filter((row) => placeNamesMatch(row.name, venueName))
        if (exact.length === 1) {
          setForm((current) => {
            if (!current || (current.kind !== 'event' && current.kind !== 'happy_hour') || current.shop) return current
            return { ...current, shop: exact[0] }
          })
        }
      })
      .catch(() => {
        if (!cancelled) setVenueChoices([])
      })
    return () => {
      cancelled = true
    }
  }, [venueName, venueShopId, townSlug])

  useEffect(() => {
    if (!form) return
    let cancelled = false
    const timer = window.setTimeout(() => {
      findQuickAddDuplicates(form, sourceUrl)
        .then((messages) => {
          if (!cancelled) setDuplicates(messages)
        })
        .catch(() => {
          if (!cancelled) setDuplicates([])
        })
    }, 400)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [form, sourceUrl])

  function rememberDraft(nextForm: QuickAddReview, nextTown = townSlug) {
    writeQuickAddDraft({
      townSlug: nextTown,
      sourceUrl,
      confidence: confidence ?? 'low',
      missing,
      form: nextForm,
    })
  }

  async function handleRead() {
    if (!town) {
      setError('Choose a town.')
      return
    }
    setReading(true)
    setError(null)
    setSaved(false)
    try {
      const { data: sessionData } = await supabase.auth.getSession()
      const token = sessionData.session?.access_token
      if (!token) throw new Error('Sign in again to use Quick add.')
      const image = mode === 'image' && file ? await fileToPayload(file) : undefined
      if (mode === 'image' && !image) throw new Error('Choose a screenshot.')
      const draft = await requestQuickAddExtract(token, {
        townName: `${town.name}, ${town.state}`,
        timeZone: town.timezone || 'America/New_York',
        mode,
        url: mode === 'link' ? url.trim() : undefined,
        text: mode === 'text' ? text : undefined,
        image,
      })
      const nextForm = reviewFromDraft(draft, town.timezone || 'America/New_York')
      const nextMissing = [...draft.missing]
      if (nextForm.kind === 'news' && !nextForm.source_url.trim() && !nextMissing.includes('Source URL')) {
        nextMissing.push('Source URL')
      }
      setForm(nextForm)
      setSourceUrl(draft.source_url)
      setConfidence(draft.confidence)
      setMissing(nextMissing)
      setFile(null)
      writeQuickAddDraft({
        townSlug: town.slug,
        sourceUrl: draft.source_url,
        confidence: draft.confidence,
        missing: nextMissing,
        form: nextForm,
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Quick add failed.')
    } finally {
      setReading(false)
    }
  }

  function changeKind(kind: QuickAddKind) {
    if (!form || form.kind === kind) return
    const next = blankReview(kind, sourceUrl, town?.timezone || 'America/New_York')
    setForm(next)
    setVenueChoices([])
    rememberDraft(next)
  }

  function openAddPlace() {
    if (!form || (form.kind !== 'event' && form.kind !== 'happy_hour') || !townSlug) return
    rememberDraft(form)
    const query = [form.venueName, form.venueAddress].filter(Boolean).join(' ')
    const params = new URLSearchParams({ town: townSlug, return: '/admin/quick-add' })
    if (query) params.set('q', query.slice(0, 180))
    navigate(`/places/add?${params.toString()}`)
  }

  function selectShop(shop: ShopTagOption | null) {
    if (!form || (form.kind !== 'event' && form.kind !== 'happy_hour')) return
    const next = { ...form, shop }
    setForm(next)
    rememberDraft(next)
  }

  function toggleDay(day: number) {
    if (!form || form.kind !== 'happy_hour') return
    const days = form.days.includes(day)
      ? form.days.filter((value) => value !== day)
      : [...form.days, day].sort((a, b) => a - b)
    const next = { ...form, days }
    setForm(next)
    rememberDraft(next)
  }

  function resetKeepTown() {
    clearQuickAddDraft()
    setForm(null)
    setSourceUrl(null)
    setConfidence(null)
    setMissing([])
    setDuplicates([])
    setVenueChoices([])
    setUrl('')
    setText('')
    setFile(null)
    setSaved(false)
    setError(null)
  }

  async function handleSave(event: FormEvent) {
    event.preventDefault()
    if (!form || !town || !user) return
    setSaving(true)
    setError(null)
    try {
      if (form.kind === 'event') {
        if (!form.shop) throw new Error('Choose a place.')
        if (!form.title.trim() || !form.date || !form.startTime) throw new Error('Title, date, and start time are required.')
        const eventUrl = form.event_url.trim()
        if (eventUrl && !isValidEventUrl(eventUrl)) throw new Error('Event link must start with http:// or https://')
        if (!form.is_free && !form.price_text.trim()) throw new Error('Enter a price or mark the event as free.')
        const starts_at = zonedLocalPartsToUtcIso(form.date, form.startTime, form.timezone)
        const ends_at = form.endTime ? zonedLocalPartsToUtcIso(form.date, form.endTime, form.timezone) : null
        if (ends_at && new Date(ends_at).getTime() < new Date(starts_at).getTime()) {
          throw new Error('End time must be after start time.')
        }
        await createShopEvent(
          {
            shop_id: form.shop.id,
            title: form.title.trim(),
            event_type: form.event_type,
            people: parsePeopleInput(form.peopleText),
            starts_at,
            ends_at,
            timezone: form.timezone.trim() || town.timezone,
            is_free: form.is_free,
            price_text: form.is_free ? null : form.price_text.trim(),
            event_url: eventUrl || null,
            description: form.description.trim() || null,
            status: form.status,
          },
          user.id,
          { source: 'link_import', source_url: sourceUrl },
        )
      } else if (form.kind === 'news') {
        if (!form.title.trim() || !form.source_name.trim()) throw new Error('Title and source name are required.')
        if (!isHttpUrl(form.source_url.trim())) throw new Error('Source URL is required and must start with http:// or https://')
        await saveNews(null, {
          town: town.slug,
          title: form.title.trim(),
          summary: form.summary.trim() || null,
          category: form.category,
          source_name: form.source_name.trim(),
          source_url: form.source_url.trim(),
          published_on: form.published_on,
          expires_on: form.expires_on || null,
          status: 'published',
          created_by: user.id,
        })
      } else if (form.kind === 'happy_hour') {
        if (!form.shop) throw new Error('Choose a place.')
        if (form.days.length === 0) throw new Error('Choose at least one day.')
        if (!form.deal.trim() || !form.start_time || !form.end_time) throw new Error('Deal, start time, and end time are required.')
        const hourSource = form.source_url.trim()
        if (hourSource && !isHttpUrl(hourSource)) throw new Error('Source URL must start with http:// or https://')
        await saveHappyHour(null, {
          town: town.slug,
          shop_id: form.shop.id,
          days: form.days,
          start_time: form.start_time,
          end_time: form.end_time,
          deal: form.deal.trim(),
          notes: form.notes.trim() || null,
          source_url: hourSource || sourceUrl,
          last_verified_at: form.last_verified_at,
          status: 'published',
          created_by: user.id,
        })
      } else {
        if (!form.name.trim()) throw new Error('Name is required.')
        const joinUrl = form.join_url.trim()
        if (joinUrl && !isHttpUrl(joinUrl)) throw new Error('Join URL must start with http:// or https://')
        await saveGroup(null, {
          town: town.slug,
          name: form.name.trim(),
          category: form.category,
          description: form.description.trim() || null,
          meets_text: form.meets_text.trim() || null,
          neighborhood: form.neighborhood.trim() || null,
          join_url: joinUrl || null,
          join_platform: form.join_platform,
          is_newcomer_friendly: form.is_newcomer_friendly,
          last_verified_at: form.last_verified_at,
          status: 'published',
          created_by: user.id,
        })
      }
      clearQuickAddDraft()
      setForm(null)
      setDuplicates([])
      setSaved(true)
    } catch (err) {
      setError(recordErrorMessage(err, 'Failed to save'))
    } finally {
      setSaving(false)
    }
  }

  const canRead =
    Boolean(townSlug) &&
    ((mode === 'link' && url.trim().length > 0) ||
      (mode === 'text' && text.trim().length > 0) ||
      (mode === 'image' && file != null))

  return (
    <section className="page quick-add">
      <PageMeta title="Quick add | aroundd" description="Admin quick add." path="/admin/quick-add" noIndex />
      <AdminNav />
      <h1>Quick add</h1>
      <p className="lead">Add an event, news item, happy hour, or group from a link, pasted text, or a screenshot.</p>

      <label className="field">
        <span>Town</span>
        <select value={townSlug} onChange={(event) => setTownSlug(event.target.value)} required>
          <option value="">Choose a town</option>
          {towns.map((item) => (
            <option key={item.slug} value={item.slug}>
              {item.name}, {item.state}
            </option>
          ))}
        </select>
      </label>

      {saved ? (
        <div className="notice">
          <p>Saved. Add another?</p>
          <button type="button" className="button" onClick={resetKeepTown}>
            Add another
          </button>
        </div>
      ) : null}

      {!form && !saved ? (
        <>
          <div className="quick-tabs" role="tablist" aria-label="What to read">
            {(
              [
                ['link', 'Link'],
                ['text', 'Paste text'],
                ['image', 'Screenshot'],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={mode === value}
                className={mode === value ? 'quick-tab quick-tab-active' : 'quick-tab'}
                onClick={() => setMode(value)}
              >
                {label}
              </button>
            ))}
          </div>
          {mode === 'link' ? (
            <label className="field">
              <span>Link</span>
              <input
                type="url"
                value={url}
                onChange={(event) => setUrl(event.target.value)}
                placeholder="https://"
              />
            </label>
          ) : null}
          {mode === 'text' ? (
            <label className="field">
              <span>Paste text</span>
              <textarea rows={8} value={text} onChange={(event) => setText(event.target.value)} />
            </label>
          ) : null}
          {mode === 'image' ? (
            <label className="field">
              <span>Screenshot</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(event) => setFile(event.target.files?.[0] ?? null)}
              />
              <span className="form-help">PNG, JPG, or WebP. 5 MB maximum. The image is not stored.</span>
            </label>
          ) : null}
          <div>
            <button type="button" className="button" onClick={handleRead} disabled={!canRead || reading}>
              {reading ? 'Reading…' : 'Read it'}
            </button>
          </div>
        </>
      ) : null}
      {form ? (
        <form className="stack-form" onSubmit={handleSave}>
          <div className="notice">
            <p>Confidence: {confidence ?? 'low'}.</p>
            {missing.length > 0 ? (
              <>
                <p>Check these fields:</p>
                <ul className="missing-list">
                  {missing.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </>
            ) : (
              <p>Nothing obvious was missing. Still read it before saving.</p>
            )}
          </div>
          {duplicates.map((message) => (
            <p key={message} className="notice">
              {message}
            </p>
          ))}
          <label className="field">
            <span>Kind</span>
            <select value={form.kind} onChange={(event) => changeKind(event.target.value as QuickAddKind)}>
              {(Object.keys(KIND_LABELS) as QuickAddKind[]).map((kind) => (
                <option key={kind} value={kind}>
                  {KIND_LABELS[kind]}
                </option>
              ))}
            </select>
          </label>
          {form.kind === 'event' ? (
            <EventFields
              form={form}
              townSlug={townSlug}
              setForm={setForm}
              onShop={selectShop}
              onAddPlace={openAddPlace}
              choices={venueChoices}
              remember={rememberDraft}
            />
          ) : null}
          {form.kind === 'news' ? <NewsFields form={form} setForm={setForm} remember={rememberDraft} /> : null}
          {form.kind === 'happy_hour' ? (
            <HourFields
              form={form}
              townSlug={townSlug}
              setForm={setForm}
              onShop={selectShop}
              onAddPlace={openAddPlace}
              onToggleDay={toggleDay}
              choices={venueChoices}
              remember={rememberDraft}
            />
          ) : null}
          {form.kind === 'group' ? <GroupFields form={form} setForm={setForm} remember={rememberDraft} /> : null}
          <div className="form-actions">
            <button type="submit" className="button" disabled={saving}>
              {saving ? 'Saving…' : 'Save'}
            </button>
            <button type="button" className="button button-secondary" onClick={resetKeepTown}>
              Start over
            </button>
          </div>
        </form>
      ) : null}

      {reading ? <LiveStatus message="Reading…" /> : null}
      {error ? <LiveAlert message={error} /> : null}
      <p>
        <Link to="/admin">Admin</Link>
      </p>
    </section>
  )
}

function VenueFields({
  venueName,
  venueAddress,
  shop,
  townSlug,
  choices,
  onShop,
  onAddPlace,
}: {
  venueName: string
  venueAddress: string
  shop: ShopTagOption | null
  townSlug: string
  choices: ShopTagOption[]
  onShop: (shop: ShopTagOption | null) => void
  onAddPlace: () => void
}) {
  const hint = [venueName, venueAddress].filter(Boolean).join(', ')
  return (
    <div className="field">
      <span>Place</span>
      {hint ? <p className="form-help">From the source: {hint}</p> : null}
      {townSlug ? (
        <ShopPicker
          townSlug={townSlug}
          selectedShop={shop}
          onSelect={onShop}
          placeholder="Search places in this town"
        />
      ) : (
        <p className="form-help">Choose a town first.</p>
      )}
      {!shop && choices.length > 0 ? (
        <div className="form-actions">
          {choices.map((choice) => (
            <button key={choice.id} type="button" className="text-button" onClick={() => onShop(choice)}>
              {choice.name}
            </button>
          ))}
        </div>
      ) : null}
      {!shop ? (
        <p>
          <button type="button" className="text-button" onClick={onAddPlace}>
            Add this place
          </button>
        </p>
      ) : null}
    </div>
  )
}

function EventFields({
  form,
  townSlug,
  setForm,
  onShop,
  onAddPlace,
  choices,
  remember,
}: {
  form: Extract<QuickAddReview, { kind: 'event' }>
  townSlug: string
  setForm: (form: QuickAddReview) => void
  onShop: (shop: ShopTagOption | null) => void
  onAddPlace: () => void
  choices: ShopTagOption[]
  remember: (form: QuickAddReview) => void
}) {
  function update(patch: Partial<Extract<QuickAddReview, { kind: 'event' }>>) {
    const next = { ...form, ...patch }
    setForm(next)
    remember(next)
  }
  return (
    <>
      <VenueFields
        venueName={form.venueName}
        venueAddress={form.venueAddress}
        shop={form.shop}
        townSlug={townSlug}
        choices={choices}
        onShop={onShop}
        onAddPlace={onAddPlace}
      />
      <label className="field">
        <span>Title</span>
        <input value={form.title} onChange={(event) => update({ title: event.target.value })} required />
      </label>
      <label className="field">
        <span>Type</span>
        <select
          value={form.event_type}
          onChange={(event) => update({ event_type: event.target.value as ShopEventType })}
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
        <input value={form.peopleText} onChange={(event) => update({ peopleText: event.target.value })} />
      </label>
      <label className="field">
        <span>Date</span>
        <input type="date" value={form.date} onChange={(event) => update({ date: event.target.value })} required />
      </label>
      <label className="field">
        <span>Start time</span>
        <input type="time" value={form.startTime} onChange={(event) => update({ startTime: event.target.value })} required />
      </label>
      <label className="field">
        <span>End time (optional)</span>
        <input type="time" value={form.endTime} onChange={(event) => update({ endTime: event.target.value })} />
      </label>
      <label className="field">
        <span>Timezone (IANA)</span>
        <input value={form.timezone} onChange={(event) => update({ timezone: event.target.value })} required />
      </label>
      <label className="field">
        <span>
          <input type="checkbox" checked={form.is_free} onChange={(event) => update({ is_free: event.target.checked })} /> Free
        </span>
      </label>
      {!form.is_free ? (
        <label className="field">
          <span>Price text</span>
          <input value={form.price_text} onChange={(event) => update({ price_text: event.target.value })} />
        </label>
      ) : null}
      <label className="field">
        <span>Event link</span>
        <input value={form.event_url} onChange={(event) => update({ event_url: event.target.value })} placeholder="https://" />
      </label>
      <label className="field">
        <span>Description (optional)</span>
        <textarea rows={4} maxLength={1000} value={form.description} onChange={(event) => update({ description: event.target.value })} />
      </label>
      <label className="field">
        <span>Status</span>
        <select
          value={form.status}
          onChange={(event) => update({ status: event.target.value === 'cancelled' ? 'cancelled' : 'published' })}
        >
          <option value="published">Published</option>
          <option value="cancelled">Cancelled</option>
        </select>
      </label>
    </>
  )
}

function NewsFields({
  form,
  setForm,
  remember,
}: {
  form: Extract<QuickAddReview, { kind: 'news' }>
  setForm: (form: QuickAddReview) => void
  remember: (form: QuickAddReview) => void
}) {
  function update(patch: Partial<Extract<QuickAddReview, { kind: 'news' }>>) {
    const next = { ...form, ...patch }
    setForm(next)
    remember(next)
  }
  return (
    <>
      <label className="field">
        <span>Title</span>
        <input value={form.title} onChange={(event) => update({ title: event.target.value })} required />
      </label>
      <label className="field">
        <span>Summary</span>
        <textarea rows={4} value={form.summary} onChange={(event) => update({ summary: event.target.value })} />
        <span className="form-help">In your own words, 1–3 sentences.</span>
      </label>
      <label className="field">
        <span>Category</span>
        <select value={form.category} onChange={(event) => update({ category: event.target.value as NewsCategory })}>
          {NEWS_CATEGORIES.map((category) => (
            <option key={category} value={category}>
              {NEWS_CATEGORY_LABELS[category]}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>Source name</span>
        <input value={form.source_name} onChange={(event) => update({ source_name: event.target.value })} required />
      </label>
      <label className="field">
        <span>Source URL</span>
        <input value={form.source_url} onChange={(event) => update({ source_url: event.target.value })} placeholder="https://" required />
      </label>
      <label className="field">
        <span>Published date</span>
        <input type="date" value={form.published_on} onChange={(event) => update({ published_on: event.target.value })} required />
      </label>
      <label className="field">
        <span>Expiry date</span>
        <input type="date" value={form.expires_on} onChange={(event) => update({ expires_on: event.target.value })} />
      </label>
    </>
  )
}

function HourFields({
  form,
  townSlug,
  setForm,
  onShop,
  onAddPlace,
  onToggleDay,
  choices,
  remember,
}: {
  form: Extract<QuickAddReview, { kind: 'happy_hour' }>
  townSlug: string
  setForm: (form: QuickAddReview) => void
  onShop: (shop: ShopTagOption | null) => void
  onAddPlace: () => void
  onToggleDay: (day: number) => void
  choices: ShopTagOption[]
  remember: (form: QuickAddReview) => void
}) {
  function update(patch: Partial<Extract<QuickAddReview, { kind: 'happy_hour' }>>) {
    const next = { ...form, ...patch }
    setForm(next)
    remember(next)
  }
  return (
    <>
      <VenueFields
        venueName={form.venueName}
        venueAddress={form.venueAddress}
        shop={form.shop}
        townSlug={townSlug}
        choices={choices}
        onShop={onShop}
        onAddPlace={onAddPlace}
      />
      <fieldset className="field">
        <legend>Days</legend>
        <div className="day-checks">
          {HAPPY_HOUR_DAYS.map((day) => (
            <label key={day}>
              <input type="checkbox" checked={form.days.includes(day)} onChange={() => onToggleDay(day)} />
              {DAY_LABELS[day]}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="field">
        <span>Start time</span>
        <input type="time" value={form.start_time} onChange={(event) => update({ start_time: event.target.value })} required />
      </label>
      <label className="field">
        <span>End time</span>
        <input type="time" value={form.end_time} onChange={(event) => update({ end_time: event.target.value })} required />
      </label>
      <label className="field">
        <span>Deal</span>
        <input value={form.deal} onChange={(event) => update({ deal: event.target.value })} required />
      </label>
      <label className="field">
        <span>Notes</span>
        <textarea rows={3} value={form.notes} onChange={(event) => update({ notes: event.target.value })} />
      </label>
      <label className="field">
        <span>Source URL</span>
        <input value={form.source_url} onChange={(event) => update({ source_url: event.target.value })} placeholder="https://" />
      </label>
      <div>
        <button
          type="button"
          className="button button-secondary"
          onClick={() => update({ last_verified_at: new Date().toISOString() })}
        >
          Verified today
        </button>
        {form.last_verified_at ? (
          <p className="form-help">Last verified {new Date(form.last_verified_at).toLocaleString()}</p>
        ) : null}
      </div>
    </>
  )
}

function GroupFields({
  form,
  setForm,
  remember,
}: {
  form: Extract<QuickAddReview, { kind: 'group' }>
  setForm: (form: QuickAddReview) => void
  remember: (form: QuickAddReview) => void
}) {
  function update(patch: Partial<Extract<QuickAddReview, { kind: 'group' }>>) {
    const next = { ...form, ...patch }
    setForm(next)
    remember(next)
  }
  return (
    <>
      <label className="field">
        <span>Name</span>
        <input value={form.name} onChange={(event) => update({ name: event.target.value })} required />
      </label>
      <label className="field">
        <span>Category</span>
        <select value={form.category} onChange={(event) => update({ category: event.target.value as GroupCategory })}>
          {GROUP_CATEGORIES.map((category) => (
            <option key={category} value={category}>
              {GROUP_CATEGORY_LABELS[category]}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>Description</span>
        <textarea rows={4} value={form.description} onChange={(event) => update({ description: event.target.value })} />
      </label>
      <label className="field">
        <span>When it meets</span>
        <input value={form.meets_text} onChange={(event) => update({ meets_text: event.target.value })} />
      </label>
      <label className="field">
        <span>Neighborhood</span>
        <input value={form.neighborhood} onChange={(event) => update({ neighborhood: event.target.value })} />
      </label>
      <label className="field">
        <span>Join URL</span>
        <input value={form.join_url} onChange={(event) => update({ join_url: event.target.value })} placeholder="https://" />
      </label>
      <label className="field">
        <span>Join platform</span>
        <select
          value={form.join_platform}
          onChange={(event) => update({ join_platform: event.target.value as JoinPlatform })}
        >
          {JOIN_PLATFORMS.map((platform) => (
            <option key={platform} value={platform}>
              {JOIN_PLATFORM_LABELS[platform]}
            </option>
          ))}
        </select>
      </label>
      <label>
        <input
          type="checkbox"
          checked={form.is_newcomer_friendly}
          onChange={(event) => update({ is_newcomer_friendly: event.target.checked })}
        />{' '}
        Newcomer friendly
      </label>
      <div>
        <button
          type="button"
          className="button button-secondary"
          onClick={() => update({ last_verified_at: new Date().toISOString() })}
        >
          Verified today
        </button>
      </div>
    </>
  )
}
