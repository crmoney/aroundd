import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { VisitJournalSheet } from '../components/VisitJournalSheet'
import { LiveAlert, LiveStatus } from '../components/LiveMessage'
import { PageMeta } from '../components/PageMeta'
import { ReviewPhotoViewer } from '../components/ReviewPhotoViewer'
import { Stamp } from '../components/Stamp'
import { useAuth } from '../lib/auth'
import {
  computeJournalPageHeight,
  getDisplayPageHeight,
} from '../lib/journalPage'
import { pickStablePrompt } from '../lib/journalPrompts'
import {
  deleteShopVisit,
  getPassportVisitById,
  type PassportVisit,
} from '../lib/passport'
import {
  formatVisitPhotoCaption,
  formatVisitSheetMeta,
  formatVisitSheetMetaShort,
  formatVisitVibesLine,
} from '../lib/stampUtils'
import { getVisitPhotoSignedUrl } from '../lib/visitPhotos'
import { NotFoundPage } from './NotFoundPage'

export function VisitDetailPage() {
  const { visitId } = useParams<{ visitId: string }>()
  const navigate = useNavigate()
  const { user, loading: authLoading } = useAuth()
  const [visit, setVisit] = useState<PassportVisit | null>(null)
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [photoUrl, setPhotoUrl] = useState<string | null>(null)
  const [photoOpen, setPhotoOpen] = useState(false)
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    if (!user || !visitId) return

    let cancelled = false
    setLoading(true)
    setError(null)
    setNotFound(false)

    getPassportVisitById(user.id, visitId)
      .then((loaded) => {
        if (cancelled) return
        if (!loaded) {
          setNotFound(true)
          return
        }
        setVisit(loaded)
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load visit')
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [user, visitId])

  useEffect(() => {
    let cancelled = false

    if (!visit?.photo_path?.trim()) {
      setPhotoUrl(null)
      return
    }

    getVisitPhotoSignedUrl(visit.photo_path)
      .then((signedUrl) => {
        if (!cancelled) setPhotoUrl(signedUrl)
      })
      .catch(() => {
        if (!cancelled) setPhotoUrl(null)
      })

    return () => {
      cancelled = true
    }
  }, [visit?.photo_path])

  const journal = visit?.journal ?? ''
  const strokes = visit?.drawing?.strokes ?? []
  const pageHeight = useMemo(
    () => computeJournalPageHeight(journal, strokes, visit?.drawing?.h),
    [journal, strokes, visit?.drawing?.h],
  )
  const displayHeight = useMemo(
    () => getDisplayPageHeight(pageHeight, journal, strokes),
    [pageHeight, journal, strokes],
  )

  async function handleDelete() {
    if (!user || !visit) return

    setDeleting(true)
    setError(null)

    try {
      await deleteShopVisit(user.id, visit.id, visit.photo_path)
      navigate('/passport', { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete visit')
      setConfirmingDelete(false)
    } finally {
      setDeleting(false)
    }
  }

  if (authLoading || (user && loading)) {
    return (
      <section className="page visit-detail-page">
        <LiveStatus message="Loading visit…" />
      </section>
    )
  }

  if (!user || notFound || !visit || !visitId) {
    return <NotFoundPage />
  }

  const writePath = `/passport/visits/${visit.id}/write`
  const drawPath = `${writePath}?mode=draw`
  const hasJournal = Boolean(journal.trim())
  const hasDrawing = strokes.length > 0
  const hasBestFind = Boolean(visit.best_find?.trim())
  const hasPhoto = Boolean(visit.photo_path?.trim() && photoUrl)
  const emptyPrompt = pickStablePrompt(visit.shop.shop_type, visit.id)
  const photoAlt = `Your photo from ${visit.shop.name}`
  const stageClassName = hasPhoto
    ? 'visit-sheet-stage visit-sheet-stage--has-photo'
    : 'visit-sheet-stage'

  return (
    <section className="page visit-detail-page">
      <PageMeta
        title="Visit | Attyc Passport"
        description="Your private visit journal entry."
        path={`/passport/visits/${visit.id}`}
        noIndex
        noFollow
      />

      <Link to="/passport" className="back-link">
        &larr; Back to passport
      </Link>

      <div className={stageClassName}>
        <article className="visit-sheet">
          <div className="visit-sheet-stamp" aria-hidden="true">
            <Stamp
              shopId={visit.shop_id}
              shopName={visit.shop.name}
              city={visit.shop.city ?? ''}
              shopType={visit.shop.shop_type}
              date={visit.visited_on}
              size={230}
            />
          </div>

          <header className="visit-sheet-header">
            <h1 className="visit-sheet-shop-name">
              <Link to={`/shops/${visit.shop_id}`}>{visit.shop.name}</Link>
            </h1>
            <p className="visit-sheet-meta visit-sheet-meta-full">
              {formatVisitSheetMeta(visit.shop.city, visit.visited_on)}
            </p>
            <p className="visit-sheet-meta visit-sheet-meta-short">
              {formatVisitSheetMetaShort(visit.shop.city, visit.visited_on)}
            </p>
            {visit.vibes.length > 0 ? (
              <p className="visit-sheet-vibes">{formatVisitVibesLine(visit.vibes)}</p>
            ) : null}
          </header>

          <VisitJournalSheet
            mode="read"
            journal={journal}
            strokes={strokes}
            pageHeight={pageHeight}
            displayHeight={displayHeight}
            placeholder={hasJournal ? undefined : emptyPrompt}
          />

          {!hasBestFind || !hasPhoto || !hasDrawing ? (
            <div className="visit-sheet-add-links">
              {!hasBestFind ? (
                <Link to={`${writePath}#best-find`} className="visit-sheet-add-link">
                  + Best find
                </Link>
              ) : null}
              {!hasPhoto ? (
                <Link to={`${writePath}#photo`} className="visit-sheet-add-link">
                  + Photo
                </Link>
              ) : null}
              {!hasDrawing ? (
                <Link to={drawPath} className="visit-sheet-add-link">
                  + Draw
                </Link>
              ) : null}
            </div>
          ) : null}

          <div className="visit-sheet-controls">
            <div className="visit-sheet-controls-left">
              <Link to={writePath} className="visit-sheet-edit-link">
                Edit
              </Link>
              {hasDrawing ? (
                <Link to={drawPath} className="visit-sheet-edit-link">
                  Edit drawing
                </Link>
              ) : null}
            </div>

            {confirmingDelete ? (
              <div className="visit-sheet-delete-confirm">
                <p>Delete this visit and its journal? This cannot be undone.</p>
                <div className="visit-sheet-delete-confirm-actions">
                  <button
                    type="button"
                    className="visit-sheet-delete-confirm-button"
                    disabled={deleting}
                    onClick={handleDelete}
                  >
                    {deleting ? 'Deleting…' : 'Confirm delete'}
                  </button>
                  <button
                    type="button"
                    className="visit-sheet-delete-cancel"
                    disabled={deleting}
                    onClick={() => setConfirmingDelete(false)}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                className="visit-sheet-delete-link"
                onClick={() => setConfirmingDelete(true)}
              >
                Delete visit
              </button>
            )}
          </div>
        </article>

        {hasBestFind ? (
          <div className="visit-best-find-slip">
            <span className="visit-best-find-slip-label">Best find</span>
            <p className="visit-best-find-slip-value">{visit.best_find}</p>
          </div>
        ) : null}

        {hasPhoto ? (
          <button
            type="button"
            className="visit-photo-snapshot"
            onClick={() => setPhotoOpen(true)}
            aria-label={`Open ${photoAlt}`}
          >
            <span className="visit-photo-tape" aria-hidden="true" />
            <span className="visit-photo-frame">
              <img src={photoUrl!} alt={photoAlt} loading="lazy" />
              <span className="visit-photo-caption">
                {formatVisitPhotoCaption(visit.visited_on)}
              </span>
            </span>
          </button>
        ) : null}

        {!hasJournal && !hasDrawing ? (
          <Link to={writePath} className="visit-sheet-write-cta">
            Write about this visit
          </Link>
        ) : null}

        <p className="visit-sheet-privacy">
          <svg
            className="visit-sheet-lock-icon"
            viewBox="0 0 16 16"
            width="14"
            height="14"
            aria-hidden="true"
          >
            <path
              fill="currentColor"
              d="M4.5 7V5.5a3.5 3.5 0 1 1 7 0V7h.75A1.25 1.25 0 0 1 13 8.25v5.5A1.25 1.25 0 0 1 11.75 15H4.25A1.25 1.25 0 0 1 3 13.75v-5.5A1.25 1.25 0 0 1 4.25 7H4.5Zm1.5 0h4V5.5a2 2 0 1 0-4 0V7Z"
            />
          </svg>
          Only you can see this page.
        </p>
      </div>

      {error ? <LiveAlert message={error} /> : null}

      {photoOpen && photoUrl ? (
        <ReviewPhotoViewer src={photoUrl} alt={photoAlt} onClose={() => setPhotoOpen(false)} />
      ) : null}
    </section>
  )
}
