import { useEffect, useState } from 'react'
import { useAuth } from '../lib/auth'
import {
  hasPendingClosureReport,
  submitClosureReport,
} from '../lib/shopClosures'
import { trackShopClosureReported } from '../lib/analytics'
import { ConfirmDialog } from './ConfirmDialog'
import { LiveAlert, LiveStatus } from './LiveMessage'

type ReportShopClosedProps = {
  shopId: string
}

export function ReportShopClosed({ shopId }: ReportShopClosedProps) {
  const { user, loading: authLoading } = useAuth()
  const [pendingReport, setPendingReport] = useState(false)
  const [checkingPending, setCheckingPending] = useState(false)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [submitted, setSubmitted] = useState(false)

  useEffect(() => {
    if (!user) return

    let cancelled = false
    setCheckingPending(true)

    hasPendingClosureReport(shopId, user.id)
      .then((hasPending) => {
        if (!cancelled) setPendingReport(hasPending)
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to check report status')
        }
      })
      .finally(() => {
        if (!cancelled) setCheckingPending(false)
      })

    return () => {
      cancelled = true
    }
  }, [shopId, user])

  if (authLoading || !user) {
    return null
  }

  if (submitted || pendingReport) {
    return (
      <LiveStatus
        className="closure-report-pending"
        message="Already reported — pending review."
      />
    )
  }

  function handleOpenDialog() {
    setReason('')
    setError(null)
    setDialogOpen(true)
  }

  function handleCloseDialog() {
    if (submitting) return
    setDialogOpen(false)
    setError(null)
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    if (!user) return

    setSubmitting(true)
    setError(null)

    try {
      await submitClosureReport(shopId, user.id, reason)
      trackShopClosureReported(shopId)
      setSubmitted(true)
      setDialogOpen(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit report')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="shop-detail-closure-cta">
      {checkingPending ? (
        <LiveStatus message="Checking report status…" />
      ) : (
        <button type="button" className="button button-secondary" onClick={handleOpenDialog}>
          Report as closed
        </button>
      )}

      {dialogOpen ? (
        <ConfirmDialog title="Report this shop as closed?" onClose={handleCloseDialog}>
          <form className="stack-form closure-report-form" onSubmit={handleSubmit}>
            <p className="form-help">
              Help other Attycans by flagging shops that appear permanently closed. An admin
              will review your report.
            </p>

            <label className="field">
              <span>Why do you think this shop is closed?</span>
              <textarea
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                rows={3}
                placeholder="Optional"
                disabled={submitting}
              />
            </label>

            <LiveAlert message={error} />

            <div className="form-actions">
              <button type="submit" className="button" disabled={submitting}>
                {submitting ? 'Submitting…' : 'Submit report'}
              </button>
              <button
                type="button"
                className="button button-secondary"
                onClick={handleCloseDialog}
                disabled={submitting}
              >
                Cancel
              </button>
            </div>
          </form>
        </ConfirmDialog>
      ) : null}
    </div>
  )
}
