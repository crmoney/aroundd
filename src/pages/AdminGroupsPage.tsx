import { useEffect, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { AdminGate } from '../components/AdminGate'
import { AdminNav } from '../components/AdminNav'
import { LiveAlert, LiveStatus } from '../components/LiveMessage'
import { PageMeta } from '../components/PageMeta'
import { useAuth } from '../lib/auth'
import {
  GROUP_CATEGORIES,
  GROUP_CATEGORY_LABELS,
  JOIN_PLATFORMS,
  JOIN_PLATFORM_LABELS,
  isHttpUrl,
  listAllGroups,
  markGroupVerified,
  recordErrorMessage,
  saveGroup,
  setGroupStatus,
  type CommunityGroup,
  type GroupCategory,
  type JoinPlatform,
  type PublishStatus,
} from '../lib/hubContent'
import { listTowns, type Town } from '../lib/towns'

type FormState = {
  id: string | null
  town: string
  name: string
  category: GroupCategory
  description: string
  meets_text: string
  neighborhood: string
  join_url: string
  join_platform: JoinPlatform
  is_newcomer_friendly: boolean
  last_verified_at: string | null
  status: PublishStatus
}

function emptyForm(town: string): FormState {
  return {
    id: null,
    town,
    name: '',
    category: 'social',
    description: '',
    meets_text: '',
    neighborhood: '',
    join_url: '',
    join_platform: 'website',
    is_newcomer_friendly: false,
    last_verified_at: null,
    status: 'published',
  }
}

function formFromGroup(group: CommunityGroup): FormState {
  return {
    id: group.id,
    town: group.town,
    name: group.name,
    category: group.category,
    description: group.description ?? '',
    meets_text: group.meets_text ?? '',
    neighborhood: group.neighborhood ?? '',
    join_url: group.join_url ?? '',
    join_platform: group.join_platform ?? 'other',
    is_newcomer_friendly: group.is_newcomer_friendly,
    last_verified_at: group.last_verified_at,
    status: group.status,
  }
}

export function AdminGroupsPage() {
  return (
    <AdminGate>
      <GroupsAdmin />
    </AdminGate>
  )
}

function GroupsAdmin() {
  const { user } = useAuth()
  const [searchParams] = useSearchParams()
  const [towns, setTowns] = useState<Town[]>([])
  const [rows, setRows] = useState<CommunityGroup[]>([])
  const [form, setForm] = useState<FormState | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function reload() {
    setRows(await listAllGroups())
  }

  useEffect(() => {
    let cancelled = false
    Promise.all([listTowns(), listAllGroups()])
      .then(([townRows, groupRows]) => {
        if (cancelled) return
        setTowns(townRows)
        setRows(groupRows)
        const preset = searchParams.get('town')
        if (preset) setForm(emptyForm(preset))
      })
      .catch((err) => {
        if (!cancelled) setError(recordErrorMessage(err, 'Failed to load groups'))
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
    if (!form.town || !form.name.trim()) {
      setError('Town and name are required.')
      return
    }
    const joinUrl = form.join_url.trim()
    if (joinUrl && !isHttpUrl(joinUrl)) {
      setError('Join URL must start with http:// or https://')
      return
    }
    setSaving(true)
    setError(null)
    try {
      await saveGroup(form.id, {
        town: form.town,
        name: form.name.trim(),
        category: form.category,
        description: form.description.trim() || null,
        meets_text: form.meets_text.trim() || null,
        neighborhood: form.neighborhood.trim() || null,
        join_url: joinUrl || null,
        join_platform: form.join_platform,
        is_newcomer_friendly: form.is_newcomer_friendly,
        last_verified_at: form.last_verified_at,
        status: form.status,
        created_by: user?.id ?? null,
      })
      setForm(null)
      await reload()
    } catch (err) {
      setError(recordErrorMessage(err, 'Failed to save group'))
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
      const saved = await markGroupVerified(form.id)
      setForm((current) => (current ? { ...current, last_verified_at: saved } : current))
      await reload()
    } catch (err) {
      setError(recordErrorMessage(err, 'Failed to mark verified'))
    }
  }

  async function handleHide(row: CommunityGroup) {
    try {
      await setGroupStatus(row.id, row.status === 'hidden' ? 'published' : 'hidden')
      await reload()
    } catch (err) {
      setError(recordErrorMessage(err, 'Failed to update status'))
    }
  }

  return (
    <section className="page">
      <PageMeta title="Groups | aroundd" description="Admin groups." path="/admin/groups" noIndex />
      <AdminNav />
      <div className="hub-section-header">
        <h1>Groups</h1>
        <button type="button" className="button" onClick={() => setForm(emptyForm(towns[0]?.slug ?? ''))}>
          Add group
        </button>
      </div>
      {loading ? <LiveStatus message="Loading groups…" /> : null}
      {error ? <LiveAlert message={error} /> : null}
      {form ? (
        <form className="stack-form" onSubmit={handleSubmit}>
          <h2>{form.id ? 'Edit group' : 'New group'}</h2>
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
            <span>Name</span>
            <input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required />
          </label>
          <label className="field">
            <span>Category</span>
            <select
              value={form.category}
              onChange={(event) => setForm({ ...form, category: event.target.value as GroupCategory })}
            >
              {GROUP_CATEGORIES.map((category) => (
                <option key={category} value={category}>
                  {GROUP_CATEGORY_LABELS[category]}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Description</span>
            <textarea
              rows={4}
              value={form.description}
              onChange={(event) => setForm({ ...form, description: event.target.value })}
            />
          </label>
          <label className="field">
            <span>When it meets</span>
            <input
              value={form.meets_text}
              onChange={(event) => setForm({ ...form, meets_text: event.target.value })}
              placeholder="Tuesdays at 6 PM"
            />
          </label>
          <label className="field">
            <span>Neighborhood</span>
            <input
              value={form.neighborhood}
              onChange={(event) => setForm({ ...form, neighborhood: event.target.value })}
            />
          </label>
          <label className="field">
            <span>Join URL</span>
            <input
              value={form.join_url}
              onChange={(event) => setForm({ ...form, join_url: event.target.value })}
              placeholder="https://"
            />
          </label>
          <label className="field">
            <span>Join platform</span>
            <select
              value={form.join_platform}
              onChange={(event) => setForm({ ...form, join_platform: event.target.value as JoinPlatform })}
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
              onChange={(event) => setForm({ ...form, is_newcomer_friendly: event.target.checked })}
            />{' '}
            Newcomer friendly
          </label>
          <div>
            <button type="button" className="button button-secondary" onClick={handleVerified}>
              Verified today
            </button>
            {form.last_verified_at ? (
              <p className="form-help">Last verified {new Date(form.last_verified_at).toLocaleString()}</p>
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
            <h2>{row.name}</h2>
            <p className="hub-meta">
              {row.town} · {GROUP_CATEGORY_LABELS[row.category] ?? row.category}
              {row.status === 'hidden' ? ' · Hidden' : ''}
            </p>
            <p className="form-actions">
              <button type="button" className="text-button" onClick={() => setForm(formFromGroup(row))}>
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
