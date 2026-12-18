import { useEffect, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { AdminGate } from '../components/AdminGate'
import { AdminNav } from '../components/AdminNav'
import { LiveAlert, LiveStatus } from '../components/LiveMessage'
import { PageMeta } from '../components/PageMeta'
import {
  listAllGuides,
  recordErrorMessage,
  saveGuide,
  setGuideStatus,
  type Guide,
  type PublishStatus,
} from '../lib/hubContent'
import { slugifyTitle } from '../lib/slug'
import { listTowns, type Town } from '../lib/towns'

type FormState = {
  id: string | null
  town: string
  title: string
  slug: string
  slugEdited: boolean
  subtitle: string
  body: string
  sort_order: string
  status: PublishStatus
}

function emptyForm(town: string): FormState {
  return {
    id: null,
    town,
    title: '',
    slug: '',
    slugEdited: false,
    subtitle: '',
    body: '',
    sort_order: '0',
    status: 'published',
  }
}

function formFromGuide(guide: Guide): FormState {
  return {
    id: guide.id,
    town: guide.town,
    title: guide.title,
    slug: guide.slug,
    slugEdited: true,
    subtitle: guide.subtitle ?? '',
    body: guide.body,
    sort_order: String(guide.sort_order),
    status: guide.status,
  }
}

export function AdminGuidesPage() {
  return (
    <AdminGate>
      <GuidesAdmin />
    </AdminGate>
  )
}

function GuidesAdmin() {
  const [searchParams] = useSearchParams()
  const [towns, setTowns] = useState<Town[]>([])
  const [rows, setRows] = useState<Guide[]>([])
  const [form, setForm] = useState<FormState | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function reload() {
    setRows(await listAllGuides())
  }

  useEffect(() => {
    let cancelled = false
    Promise.all([listTowns(), listAllGuides()])
      .then(([townRows, guideRows]) => {
        if (cancelled) return
        setTowns(townRows)
        setRows(guideRows)
        const preset = searchParams.get('town')
        if (preset) setForm(emptyForm(preset))
      })
      .catch((err) => {
        if (!cancelled) setError(recordErrorMessage(err, 'Failed to load guides'))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [searchParams])

  function updateTitle(title: string) {
    if (!form) return
    setForm({
      ...form,
      title,
      slug: form.slugEdited ? form.slug : slugifyTitle(title),
    })
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!form) return
    const slug = slugifyTitle(form.slug || form.title)
    if (!form.town || !form.title.trim() || !slug) {
      setError('Town, title, and slug are required.')
      return
    }
    const sortOrder = Number.parseInt(form.sort_order, 10)
    if (!Number.isFinite(sortOrder)) {
      setError('Sort order must be a number.')
      return
    }
    setSaving(true)
    setError(null)
    try {
      await saveGuide(form.id, {
        town: form.town,
        title: form.title.trim(),
        slug,
        subtitle: form.subtitle.trim() || null,
        body: form.body,
        sort_order: sortOrder,
        status: form.status,
      })
      setForm(null)
      await reload()
    } catch (err) {
      setError(recordErrorMessage(err, 'Failed to save guide'))
    } finally {
      setSaving(false)
    }
  }

  async function handleHide(row: Guide) {
    try {
      await setGuideStatus(row.id, row.status === 'hidden' ? 'published' : 'hidden')
      await reload()
    } catch (err) {
      setError(recordErrorMessage(err, 'Failed to update status'))
    }
  }

  return (
    <section className="page">
      <PageMeta title="Guides | aroundd" description="Admin guides." path="/admin/guides" noIndex />
      <AdminNav />
      <div className="hub-section-header">
        <h1>Guides</h1>
        <button type="button" className="button" onClick={() => setForm(emptyForm(towns[0]?.slug ?? ''))}>
          Add guide
        </button>
      </div>
      {loading ? <LiveStatus message="Loading guides…" /> : null}
      {error ? <LiveAlert message={error} /> : null}
      {form ? (
        <form className="stack-form" onSubmit={handleSubmit}>
          <h2>{form.id ? 'Edit guide' : 'New guide'}</h2>
          <label className="field">
            <span>Town</span>
            <select value={form.town} onChange={(event) => setForm({ ...form, town: event.target.value })} required>
              <option value="">Choose a town</option>
              {towns.map((town) => (
                <option key={town.slug} value={town.slug}>
                  {town.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Title</span>
            <input value={form.title} onChange={(event) => updateTitle(event.target.value)} required />
          </label>
          <label className="field">
            <span>Slug</span>
            <input
              value={form.slug}
              onChange={(event) => setForm({ ...form, slug: event.target.value, slugEdited: true })}
              required
            />
          </label>
          <label className="field">
            <span>Subtitle</span>
            <input
              value={form.subtitle}
              onChange={(event) => setForm({ ...form, subtitle: event.target.value })}
            />
          </label>
          <label className="field">
            <span>Body</span>
            <textarea
              rows={12}
              value={form.body}
              onChange={(event) => setForm({ ...form, body: event.target.value })}
              placeholder="Markdown"
            />
          </label>
          <label className="field">
            <span>Sort order</span>
            <input
              inputMode="numeric"
              value={form.sort_order}
              onChange={(event) => setForm({ ...form, sort_order: event.target.value })}
            />
          </label>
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
            <h2>{row.title}</h2>
            <p className="hub-meta">
              {row.town}/{row.slug}
              {row.status === 'hidden' ? ' · Hidden' : ''}
            </p>
            <p className="form-actions">
              <button type="button" className="text-button" onClick={() => setForm(formFromGuide(row))}>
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
