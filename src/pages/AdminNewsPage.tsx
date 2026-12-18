import { useEffect, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { AdminGate } from '../components/AdminGate'
import { AdminNav } from '../components/AdminNav'
import { LiveAlert, LiveStatus } from '../components/LiveMessage'
import { PageMeta } from '../components/PageMeta'
import { useAuth } from '../lib/auth'
import {
  NEWS_CATEGORIES,
  NEWS_CATEGORY_LABELS,
  formatPublishedDate,
  isHttpUrl,
  listAllNews,
  recordErrorMessage,
  saveNews,
  setNewsStatus,
  type NewsCategory,
  type NewsItem,
  type NewsStatus,
} from '../lib/hubContent'
import { listTowns, type Town } from '../lib/towns'

type FormState = {
  id: string | null
  town: string
  title: string
  summary: string
  category: NewsCategory
  source_name: string
  source_url: string
  published_on: string
  expires_on: string
  status: NewsStatus
}

const STATUS_LABELS: Record<NewsStatus, string> = {
  published: 'Published',
  pending: 'Waiting for review',
  hidden: 'Hidden',
}

function today(): string {
  return new Date().toISOString().slice(0, 10)
}

function emptyForm(town: string): FormState {
  return {
    id: null,
    town,
    title: '',
    summary: '',
    category: 'community',
    source_name: '',
    source_url: '',
    published_on: today(),
    expires_on: '',
    status: 'published',
  }
}

function formFromNews(item: NewsItem): FormState {
  return {
    id: item.id,
    town: item.town,
    title: item.title,
    summary: item.summary ?? '',
    category: item.category,
    source_name: item.source_name,
    source_url: item.source_url,
    published_on: item.published_on.slice(0, 10),
    expires_on: item.expires_on?.slice(0, 10) ?? '',
    status: item.status,
  }
}

export function AdminNewsPage() {
  return (
    <AdminGate>
      <NewsAdmin />
    </AdminGate>
  )
}

function NewsAdmin() {
  const { user } = useAuth()
  const [searchParams] = useSearchParams()
  const [towns, setTowns] = useState<Town[]>([])
  const [rows, setRows] = useState<NewsItem[]>([])
  const [form, setForm] = useState<FormState | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function reload() {
    setRows(await listAllNews())
  }

  useEffect(() => {
    let cancelled = false
    Promise.all([listTowns(), listAllNews()])
      .then(([townRows, newsRows]) => {
        if (cancelled) return
        setTowns(townRows)
        setRows(newsRows)
        const editId = searchParams.get('edit')
        const editing = editId ? newsRows.find((row) => row.id === editId) : null
        const preset = searchParams.get('town')
        if (editing) setForm(formFromNews(editing))
        else if (preset) setForm(emptyForm(preset))
      })
      .catch((err) => {
        if (!cancelled) setError(recordErrorMessage(err, 'Failed to load news'))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [searchParams])

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!form) return
    if (!form.town || !form.title.trim() || !form.source_name.trim()) {
      setError('Town, title, and source name are required.')
      return
    }
    const sourceUrl = form.source_url.trim()
    if (!isHttpUrl(sourceUrl)) {
      setError('Source URL is required and must start with http:// or https://')
      return
    }
    setSaving(true)
    setError(null)
    try {
      await saveNews(form.id, {
        town: form.town,
        title: form.title.trim(),
        summary: form.summary.trim() || null,
        category: form.category,
        source_name: form.source_name.trim(),
        source_url: sourceUrl,
        published_on: form.published_on,
        expires_on: form.expires_on || null,
        status: form.status,
        created_by: user?.id ?? null,
      })
      setForm(null)
      await reload()
    } catch (err) {
      setError(recordErrorMessage(err, 'Failed to save news'))
    } finally {
      setSaving(false)
    }
  }

  async function handleStatus(row: NewsItem, status: NewsStatus) {
    try {
      await setNewsStatus(row.id, status)
      await reload()
    } catch (err) {
      setError(recordErrorMessage(err, 'Failed to update status'))
    }
  }

  return (
    <section className="page">
      <PageMeta title="News | aroundd" description="Admin news." path="/admin/news" noIndex />
      <AdminNav />
      <div className="hub-section-header">
        <h1>News</h1>
        <button type="button" className="button" onClick={() => setForm(emptyForm(towns[0]?.slug ?? ''))}>
          Add news
        </button>
      </div>
      {loading ? <LiveStatus message="Loading news…" /> : null}
      {error ? <LiveAlert message={error} /> : null}
      {form ? (
        <form className="stack-form" onSubmit={handleSubmit}>
          <h2>{form.id ? 'Edit news' : 'New news item'}</h2>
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
            <input value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} required />
          </label>
          <label className="field">
            <span>Summary</span>
            <textarea
              rows={4}
              value={form.summary}
              onChange={(event) => setForm({ ...form, summary: event.target.value })}
            />
            <span className="form-help">Write it in your own words, 1–3 sentences.</span>
          </label>
          <label className="field">
            <span>Category</span>
            <select
              value={form.category}
              onChange={(event) => setForm({ ...form, category: event.target.value as NewsCategory })}
            >
              {NEWS_CATEGORIES.map((category) => (
                <option key={category} value={category}>
                  {NEWS_CATEGORY_LABELS[category]}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Source name</span>
            <input
              value={form.source_name}
              onChange={(event) => setForm({ ...form, source_name: event.target.value })}
              required
            />
          </label>
          <label className="field">
            <span>Source URL</span>
            <input
              value={form.source_url}
              onChange={(event) => setForm({ ...form, source_url: event.target.value })}
              placeholder="https://"
              required
            />
          </label>
          <label className="field">
            <span>Published date</span>
            <input
              type="date"
              value={form.published_on}
              onChange={(event) => setForm({ ...form, published_on: event.target.value })}
              required
            />
          </label>
          <label className="field">
            <span>Expiry date</span>
            <input
              type="date"
              value={form.expires_on}
              onChange={(event) => setForm({ ...form, expires_on: event.target.value })}
            />
            <span className="form-help">Optional. Hidden from the town page after this date.</span>
          </label>
          <label className="field">
            <span>Status</span>
            <select
              value={form.status}
              onChange={(event) => setForm({ ...form, status: event.target.value as NewsStatus })}
            >
              {(Object.keys(STATUS_LABELS) as NewsStatus[]).map((status) => (
                <option key={status} value={status}>
                  {STATUS_LABELS[status]}
                </option>
              ))}
            </select>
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
              {row.town} · {formatPublishedDate(row.published_on)}
              {row.status !== 'published' ? ` · ${STATUS_LABELS[row.status]}` : ''}
            </p>
            <p className="form-actions">
              <button type="button" className="text-button" onClick={() => setForm(formFromNews(row))}>
                Edit
              </button>
              {row.status !== 'published' ? (
                <button type="button" className="text-button" onClick={() => handleStatus(row, 'published')}>
                  {row.status === 'pending' ? 'Approve' : 'Publish'}
                </button>
              ) : null}
              {row.status !== 'hidden' ? (
                <button type="button" className="text-button" onClick={() => handleStatus(row, 'hidden')}>
                  Hide
                </button>
              ) : null}
            </p>
          </li>
        ))}
      </ul>
    </section>
  )
}
