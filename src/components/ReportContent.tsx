import { useEffect, useState } from 'react'
import { useAuth } from '../lib/auth'
import {
  hasPendingContentReport,
  submitContentReport,
} from '../lib/contentReports'
import { trackContentReported } from '../lib/analytics'
import type { ContentReportType } from '../types/database'
import { ConfirmDialog } from './ConfirmDialog'
import { LiveAlert, LiveStatus } from './LiveMessage'

type ReportContentProps = {
  contentType: ContentReportType
  contentId: string
  shopId?: string | null
  authorUserId?: string | null
}

export function ReportContent({
  contentType,
  contentId,
  shopId,
  authorUserId,
}: ReportContentProps) {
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

    hasPendingContentReport(contentType, contentId, user.id)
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
  }, [contentType, contentId, user])

  if (authLoading || !user) {
    return null
  }

  if (authorUserId && user.id === authorUserId) {
    return null
  }

  if (submitted || pendingReport) {
    return <LiveStatus as="span" className="content-report-pending" message="Already reported" />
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
      await submitContentReport({
        contentType,
        contentId,
        shopId: shopId ?? null,
        userId: user.id,
        reason,
      })
      trackContentReported({ content_type: contentType, shop_id: shopId ?? null })
      setSubmitted(true)
      setDialogOpen(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit report')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <>
      {checkingPending ? (
        <LiveStatus as="span" className="content-report-status form-help" message="Checking report status…" />
      ) : (
        <button type="button" className="text-button content-report-button" onClick={handleOpenDialog}>
          Report
        </button>
      )}

      <LiveAlert as="span" className="form-error content-report-error" message={error && !dialogOpen ? error : null} />

      {dialogOpen ? (
        <ConfirmDialog title="Report this content?" onClose={handleCloseDialog}>
          <form className="stack-form content-report-form" onSubmit={handleSubmit}>
            <p className="form-help">
              Flag content that seems inappropriate, spam, or off-topic. An admin will review your
              report.
            </p>

            <label className="field">
              <span>Why are you reporting this?</span>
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
    </>
  )
}
