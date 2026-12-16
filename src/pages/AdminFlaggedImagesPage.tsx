import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { AdminNav } from '../components/AdminNav'
import { ProfileLink } from '../components/ProfileLink'
import { useAuth } from '../lib/auth'
import {
  approveFlaggedImage,
  formatFlaggedImageTime,
  getPendingFlaggedImages,
  removeFlaggedImage,
  sourceTypeLabel,
} from '../lib/flaggedImages'
import type { PendingFlaggedImage } from '../types/database'
import { LiveAlert, LiveStatus } from '../components/LiveMessage'

const ADMIN_EMAIL = 'hello@createmoney.co'

export function AdminFlaggedImagesPage() {
  const { user, loading: authLoading } = useAuth()
  const [items, setItems] = useState<PendingFlaggedImage[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [processingId, setProcessingId] = useState<string | null>(null)

  const authorized = user?.email === ADMIN_EMAIL

  useEffect(() => {
    if (!authorized) return

    let cancelled = false
    setLoading(true)
    setError(null)

    getPendingFlaggedImages()
      .then((data) => {
        if (!cancelled) setItems(data)
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load flagged images')
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [authorized])

  async function handleApprove(item: PendingFlaggedImage) {
    if (!user) return

    setProcessingId(item.id)
    setActionError(null)

    try {
      await approveFlaggedImage(item.id, user.id)
      setItems((current) => current.filter((entry) => entry.id !== item.id))
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to approve flagged image'
      setActionError(`Could not approve flagged image: ${message}`)
    } finally {
      setProcessingId(null)
    }
  }

  async function handleRemove(item: PendingFlaggedImage) {
    if (!user) return

    setProcessingId(item.id)
    setActionError(null)

    try {
      await removeFlaggedImage(item.id)
      setItems((current) => current.filter((entry) => entry.id !== item.id))
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to remove flagged image'
      setActionError(`Could not remove flagged image: ${message}`)
    } finally {
      setProcessingId(null)
    }
  }

  if (authLoading) {
    return (
      <section className="page admin-flagged-images-page">
        <LiveStatus message="Checking sign-in status…" />
      </section>
    )
  }

  if (!authorized) {
    return (
      <section className="page admin-flagged-images-page">
        <h1>Not authorized</h1>
        <p className="lead">You do not have access to this page.</p>
      </section>
    )
  }

  return (
    <section className="page admin-flagged-images-page">
      <AdminNav />
      <h1>Flagged images</h1>
      <p className="lead">Review images flagged by automated SafeSearch moderation.</p>

      <LiveStatus message={loading ? 'Loading pending flagged images…' : null} />
      <LiveAlert message={error} />
      {actionError ? (
        <LiveAlert className="form-error admin-flagged-images-action-error" message={actionError} />
      ) : null}

      {!loading && !error && items.length === 0 ? (
        <p className="reviews-empty">No pending flagged images.</p>
      ) : null}

      {items.length > 0 ? (
        <ul className="admin-flagged-images-list">
          {items.map((item) => (
            <li key={item.id} className="flagged-image-card">
              <div className="flagged-image-card-preview">
                <img src={item.image_url} alt="Flagged image preview" className="flagged-image-preview" loading="lazy" />
              </div>

              <div className="flagged-image-card-body">
                <header className="flagged-image-card-header">
                  <div>
                    <p className="flagged-image-type">{sourceTypeLabel(item.source_type)}</p>
                    <h2>
                      <Link to={item.content_link_path}>{item.content_link_label}</Link>
                    </h2>
                  </div>
                  <time dateTime={item.created_at} title={new Date(item.created_at).toLocaleString()}>
                    Flagged {formatFlaggedImageTime(item.created_at)}
                  </time>
                </header>

                <p className="flagged-image-meta">
                  Uploaded by{' '}
                  {item.uploaded_by ? (
                    <ProfileLink
                      userId={item.uploaded_by}
                      profile={
                        item.uploader_display_name
                          ? {
                              id: item.uploaded_by,
                              display_name: item.uploader_display_name,
                              avatar_url: null,
                            }
                          : null
                      }
                    />
                  ) : (
                    'Unknown user'
                  )}
                </p>

                <p className="flagged-image-safe-search">{item.safe_search_summary}</p>

                <div className="form-actions flagged-image-card-actions">
                  <button
                    type="button"
                    className="button button-secondary"
                    disabled={processingId === item.id}
                    onClick={() => void handleApprove(item)}
                  >
                    {processingId === item.id ? 'Processing…' : 'Approve'}
                  </button>
                  <button
                    type="button"
                    className="button"
                    disabled={processingId === item.id}
                    onClick={() => void handleRemove(item)}
                  >
                    Remove
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  )
}
