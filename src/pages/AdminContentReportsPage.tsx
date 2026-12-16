import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { AdminNav } from '../components/AdminNav'
import { ProfileLink } from '../components/ProfileLink'
import { useAuth } from '../lib/auth'
import {
  dismissContentReport,
  getPendingContentReports,
  removeReportedContent,
} from '../lib/contentReports'
import type { PendingContentReport } from '../types/database'
import { LiveAlert, LiveStatus } from '../components/LiveMessage'

const ADMIN_EMAIL = 'hello@createmoney.co'

function formatReportDate(isoDate: string): string {
  return new Date(isoDate).toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

function contentTypeLabel(contentType: PendingContentReport['content_type']): string {
  switch (contentType) {
    case 'review':
      return 'Review'
    case 'comment':
      return 'Q&A comment'
    case 'feed_post':
      return 'Feed post'
    case 'feed_post_comment':
      return 'Feed comment'
  }
}

export function AdminContentReportsPage() {
  const { user, loading: authLoading } = useAuth()
  const [reports, setReports] = useState<PendingContentReport[]>([])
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

    getPendingContentReports()
      .then((data) => {
        if (!cancelled) setReports(data)
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load content reports')
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [authorized])

  async function handleRemove(report: PendingContentReport) {
    if (!user) return

    setProcessingId(report.id)
    setActionError(null)

    try {
      await removeReportedContent(report.id)
      setReports((current) => current.filter((item) => item.id !== report.id))
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to remove reported content'
      setActionError(`Could not remove content for ${report.shop_name}: ${message}`)
    } finally {
      setProcessingId(null)
    }
  }

  async function handleDismiss(report: PendingContentReport) {
    if (!user) return

    setProcessingId(report.id)
    setActionError(null)

    try {
      await dismissContentReport(report.id)
      setReports((current) => current.filter((item) => item.id !== report.id))
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to dismiss content report'
      setActionError(`Could not dismiss report for ${report.shop_name}: ${message}`)
    } finally {
      setProcessingId(null)
    }
  }

  if (authLoading) {
    return (
      <section className="page admin-reports-page">
        <LiveStatus message="Checking sign-in status…" />
      </section>
    )
  }

  if (!authorized) {
    return (
      <section className="page admin-reports-page">
        <h1>Not authorized</h1>
        <p className="lead">You do not have access to this page.</p>
      </section>
    )
  }

  return (
    <section className="page admin-reports-page">
      <AdminNav />
      <h1>Content reports</h1>
      <p className="lead">Review pending reports on reviews, Q&amp;A comments, and feed posts.</p>

      <LiveStatus message={loading ? 'Loading pending reports…' : null} />
      <LiveAlert message={error} />
      {actionError ? (
        <LiveAlert className="form-error admin-reports-action-error" message={actionError} />
      ) : null}

      {!loading && !error && reports.length === 0 ? (
        <p className="reviews-empty">No pending content reports.</p>
      ) : null}

      {reports.length > 0 ? (
        <ul className="admin-reports-list">
          {reports.map((report) => (
            <li key={report.id} className="content-report-card">
              <header className="content-report-card-header">
                <div>
                  <p className="content-report-type">{contentTypeLabel(report.content_type)}</p>
                  <h2>
                    {report.shop_id ? (
                      <Link to={`/shops/${report.shop_id}`}>{report.shop_name}</Link>
                    ) : (
                      report.shop_name
                    )}
                  </h2>
                </div>
                <time dateTime={report.created_at}>
                  Reported {formatReportDate(report.created_at)}
                </time>
              </header>

              <blockquote className="content-report-preview">{report.content_preview}</blockquote>

              {report.review_photo_url ? (
                <img
                  src={report.review_photo_url}
                  alt="Photo attached to reported review"
                  className="content-report-review-photo"
                  loading="lazy"
                />
              ) : null}

              <p className="content-report-meta">
                Reported by{' '}
                <ProfileLink
                  userId={report.reported_by}
                  profile={
                    report.reporter_display_name
                      ? {
                          id: report.reported_by,
                          display_name: report.reporter_display_name,
                          avatar_url: null,
                        }
                      : null
                  }
                />
              </p>

              <p className="content-report-reason">
                {report.reason?.trim() ? report.reason : 'No reason given'}
              </p>

              <div className="form-actions content-report-card-actions">
                <button
                  type="button"
                  className="button"
                  disabled={processingId === report.id}
                  onClick={() => handleRemove(report)}
                >
                  {processingId === report.id ? 'Processing…' : 'Remove Content'}
                </button>
                <button
                  type="button"
                  className="button button-secondary"
                  disabled={processingId === report.id}
                  onClick={() => handleDismiss(report)}
                >
                  Dismiss
                </button>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  )
}
