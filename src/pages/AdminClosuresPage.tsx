import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { AdminNav } from '../components/AdminNav'
import { useAuth } from '../lib/auth'
import {
  confirmShopClosure,
  dismissClosureReport,
  getPendingClosureReports,
} from '../lib/shopClosures'
import type { PendingClosureReport } from '../types/database'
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

export function AdminClosuresPage() {
  const { user, loading: authLoading } = useAuth()
  const [reports, setReports] = useState<PendingClosureReport[]>([])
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

    getPendingClosureReports()
      .then((data) => {
        if (!cancelled) setReports(data)
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load closure reports')
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [authorized])

  async function handleConfirm(report: PendingClosureReport) {
    if (!user) return

    if (!report.shop_id) {
      setActionError(
        `Could not confirm closure for ${report.shop_name}: this report is missing a shop id.`,
      )
      return
    }

    setProcessingId(report.id)
    setActionError(null)

    try {
      await confirmShopClosure(report.id, report.shop_id)
      setReports((current) => current.filter((item) => item.id !== report.id))
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to confirm shop closure'
      setActionError(`Could not confirm closure for ${report.shop_name}: ${message}`)
    } finally {
      setProcessingId(null)
    }
  }

  async function handleDismiss(report: PendingClosureReport) {
    if (!user) return

    setProcessingId(report.id)
    setActionError(null)

    try {
      await dismissClosureReport(report.id)
      setReports((current) => current.filter((item) => item.id !== report.id))
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to dismiss closure report'
      setActionError(`Could not dismiss report for ${report.shop_name}: ${message}`)
    } finally {
      setProcessingId(null)
    }
  }

  if (authLoading) {
    return (
      <section className="page admin-closures-page">
        <LiveStatus message="Checking sign-in status…" />
      </section>
    )
  }

  if (!authorized) {
    return (
      <section className="page admin-closures-page">
        <h1>Not authorized</h1>
        <p className="lead">You do not have access to this page.</p>
      </section>
    )
  }

  return (
    <section className="page admin-closures-page">
      <AdminNav />
      <h1>Shop closure reports</h1>
      <p className="lead">Review pending reports and confirm or dismiss each one.</p>

      <LiveStatus message={loading ? 'Loading pending reports…' : null} />
      <LiveAlert message={error} />
      {actionError ? (
        <LiveAlert className="form-error admin-closures-action-error" message={actionError} />
      ) : null}

      {!loading && !error && reports.length === 0 ? (
        <p className="reviews-empty">No pending closure reports.</p>
      ) : null}

      {reports.length > 0 ? (
        <ul className="admin-closures-list">
          {reports.map((report) => (
            <li key={report.id} className="closure-report-card">
              <header className="closure-report-card-header">
                <div>
                  <h2>
                    <Link to={`/shops/${report.shop_id}`}>{report.shop_name}</Link>
                  </h2>
                  <p className="closure-report-address">{report.shop_address}</p>
                </div>
                <time dateTime={report.created_at}>
                  Reported {formatReportDate(report.created_at)}
                </time>
              </header>

              <p className="closure-report-reason">
                {report.reason?.trim() ? report.reason : 'No reason given'}
              </p>

              <div className="form-actions closure-report-card-actions">
                <button
                  type="button"
                  className="button"
                  disabled={processingId === report.id}
                  onClick={() => handleConfirm(report)}
                >
                  {processingId === report.id ? 'Processing…' : 'Confirm Closed'}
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
