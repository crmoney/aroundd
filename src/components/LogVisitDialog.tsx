import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { LiveAlert } from './LiveMessage'
import { Stamp } from './Stamp'
import { trackVisitLogged } from '../lib/analytics'
import { logShopVisit, VISIT_VIBES, type VisitVibe } from '../lib/passport'
import { todayIsoDate } from '../lib/stampUtils'
import type { Shop } from '../types/database'

type LogVisitDialogProps = {
  shop: Shop
  userId: string
  visitCount: number
  onClose: () => void
  onSuccess: () => void
  onOpenReview: () => void
}

export function LogVisitDialog({
  shop,
  userId,
  visitCount,
  onClose,
  onSuccess,
  onOpenReview,
}: LogVisitDialogProps) {
  const [visitedOn, setVisitedOn] = useState(() => todayIsoDate())
  const [vibes, setVibes] = useState<VisitVibe[]>([])
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [stamped, setStamped] = useState(false)
  const [savedVisitId, setSavedVisitId] = useState<string | null>(null)

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !submitting) onClose()
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [onClose, submitting])

  function toggleVibe(vibe: VisitVibe) {
    setVibes((current) =>
      current.includes(vibe) ? current.filter((item) => item !== vibe) : [...current, vibe],
    )
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setSubmitting(true)
    setError(null)

    try {
      const visit = await logShopVisit({
        userId,
        shopId: shop.id,
        visitedOn,
        vibes,
      })
      trackVisitLogged(shop.id, shop.shop_type)
      setSavedVisitId(visit.id)
      setStamped(true)
      onSuccess()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to log visit')
    } finally {
      setSubmitting(false)
    }
  }

  function handleOpenReview() {
    onClose()
    onOpenReview()
  }

  const title = visitCount > 0 ? 'Log another visit' : 'Been here'
  const dialogTitleId = 'log-visit-dialog-title'

  return (
    <div
      className="dialog-overlay log-visit-dialog-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby={dialogTitleId}
      onClick={submitting ? undefined : onClose}
    >
      <div
        className="dialog-panel log-visit-dialog"
        onClick={(event) => event.stopPropagation()}
      >
        {stamped ? (
          <div className="log-visit-success">
            <Stamp
              shopId={shop.id}
              shopName={shop.name}
              city={shop.city ?? ''}
              shopType={shop.shop_type}
              date={visitedOn}
              size={220}
              className="log-visit-success-stamp"
            />
            <h2 id={dialogTitleId}>Stamped!</h2>
            <div className="form-actions log-visit-success-actions">
              {savedVisitId ? (
                <Link
                  to={`/passport/visits/${savedVisitId}/write`}
                  className="button"
                  onClick={onClose}
                >
                  + Write in your journal
                </Link>
              ) : null}
              <Link to="/passport" className="button button-secondary" onClick={onClose}>
                View my passport
              </Link>
              <button type="button" className="button button-secondary" onClick={onClose}>
                Done
              </button>
            </div>
          </div>
        ) : (
          <form className="log-visit-form" onSubmit={handleSubmit}>
            <h2 id={dialogTitleId}>{title}</h2>
            <p className="form-help">Log a visit to {shop.name} and collect a stamp.</p>

            <label className="field">
              <span>Date visited</span>
              <input
                type="date"
                value={visitedOn}
                max={todayIsoDate()}
                required
                onChange={(event) => setVisitedOn(event.target.value)}
              />
            </label>

            <fieldset className="fieldset log-visit-vibes">
              <legend>Vibes (optional)</legend>
              <div className="tag-picker">
                {VISIT_VIBES.map((vibe) => {
                  const selected = vibes.includes(vibe)
                  return (
                    <button
                      key={vibe}
                      type="button"
                      className={selected ? 'tag-chip tag-chip-selected' : 'tag-chip'}
                      aria-pressed={selected}
                      onClick={() => toggleVibe(vibe)}
                    >
                      {vibe}
                    </button>
                  )
                })}
              </div>
            </fieldset>

            {error ? <LiveAlert message={error} /> : null}

            <div className="form-actions log-visit-form-actions">
              <button type="submit" className="button" disabled={submitting}>
                {submitting ? 'Stamping…' : 'Stamp my passport'}
              </button>
              <button
                type="button"
                className="button button-secondary"
                onClick={onClose}
                disabled={submitting}
              >
                Cancel
              </button>
            </div>

            <p className="log-visit-review-link">
              <button type="button" className="text-button" onClick={handleOpenReview}>
                Also rate it on the four categories
              </button>
            </p>
          </form>
        )}
      </div>
    </div>
  )
}
