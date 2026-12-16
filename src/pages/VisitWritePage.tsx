import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react'
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { VisitJournalSheet } from '../components/VisitJournalSheet'
import { LiveAlert, LiveStatus } from '../components/LiveMessage'
import { PageMeta } from '../components/PageMeta'
import { Stamp } from '../components/Stamp'
import { trackDrawingSaved, trackJournalSaved } from '../lib/analytics'
import { useAuth } from '../lib/auth'
import {
  clearVisitJournalDraft,
  loadVisitJournalDraft,
  saveVisitJournalDraft,
  type VisitWriteMode,
} from '../lib/journalDraft'
import {
  computeJournalPageHeight,
  resolveJournalForSave,
} from '../lib/journalPage'
import {
  getPromptsForShopType,
  nextPromptIndex,
} from '../lib/journalPrompts'
import {
  getPassportVisitById,
  updateVisitJournal,
  type PassportVisit,
} from '../lib/passport'
import {
  formatVisitSheetMeta,
  formatVisitSheetMetaShort,
  formatVisitVibesLine,
} from '../lib/stampUtils'
import {
  drawingFromStrokes,
  drawingsEqual,
  sanitizeVisitDrawing,
  strokeCountBucket,
  type VisitDrawingStroke,
} from '../lib/visitDrawing'
import {
  deleteVisitPhotoStorage,
  getVisitPhotoSignedUrl,
  uploadVisitPhoto,
} from '../lib/visitPhotos'
import { NotFoundPage } from './NotFoundPage'

const JOURNAL_MAX = 5000
const JOURNAL_COUNTER_THRESHOLD = 4500
const BEST_FIND_MAX = 140

function resolveInitialWriteMode(searchParams: URLSearchParams): VisitWriteMode {
  return searchParams.get('mode') === 'draw' ? 'draw' : 'type'
}

function mergeDraftText(draftValue: string, loadedValue: string | null | undefined): string {
  return draftValue.trim() ? draftValue : (loadedValue ?? '')
}

export function VisitWritePage() {
  const { visitId } = useParams<{ visitId: string }>()
  const [searchParams] = useSearchParams()
  const location = useLocation()
  const navigate = useNavigate()
  const { user, loading: authLoading } = useAuth()
  const bestFindRef = useRef<HTMLInputElement>(null)
  const photoInputRef = useRef<HTMLInputElement>(null)

  const [visit, setVisit] = useState<PassportVisit | null>(null)
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [writeMode, setWriteMode] = useState<VisitWriteMode>(() =>
    resolveInitialWriteMode(searchParams),
  )
  const [journal, setJournal] = useState('')
  const [bestFind, setBestFind] = useState('')
  const [promptIndex, setPromptIndex] = useState(0)
  const [drawingStrokes, setDrawingStrokes] = useState<VisitDrawingStroke[]>([])
  const [savedDrawingStrokes, setSavedDrawingStrokes] = useState<VisitDrawingStroke[]>([])
  const [savedJournal, setSavedJournal] = useState('')
  const [savedBestFind, setSavedBestFind] = useState('')
  const [journalExplicitlyCleared, setJournalExplicitlyCleared] = useState(false)

  const [existingPhotoPath, setExistingPhotoPath] = useState<string | null>(null)
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null)
  const [photoFile, setPhotoFile] = useState<File | null>(null)
  const [removePhoto, setRemovePhoto] = useState(false)
  const [photoProcessing, setPhotoProcessing] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [leaveConfirmOpen, setLeaveConfirmOpen] = useState(false)

  const pageHeight = useMemo(
    () => computeJournalPageHeight(journal, drawingStrokes, visit?.drawing?.h),
    [journal, drawingStrokes, visit?.drawing?.h],
  )

  const journalDirty = journal !== savedJournal
  const bestFindDirty = bestFind !== savedBestFind
  const photoDirty = photoFile !== null || (removePhoto && Boolean(existingPhotoPath))
  const drawingDirty = !drawingsEqual(drawingStrokes, savedDrawingStrokes)
  const hasUnsavedChanges = journalDirty || bestFindDirty || photoDirty || drawingDirty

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
        setExistingPhotoPath(loaded.photo_path)
        setSavedJournal(loaded.journal ?? '')
        setSavedBestFind(loaded.best_find ?? '')
        setJournalExplicitlyCleared(false)

        const savedDrawing = loaded.drawing?.strokes ?? []
        const draft = loadVisitJournalDraft(loaded.id)

        if (draft) {
          const mergedJournal = mergeDraftText(draft.journal, loaded.journal)
          setJournal(mergedJournal)
          setBestFind(mergeDraftText(draft.bestFind, loaded.best_find))
          setPromptIndex(draft.promptIndex)
          setWriteMode(draft.writeMode ?? resolveInitialWriteMode(searchParams))
          const draftDrawing = draft.drawingStrokes
            ? sanitizeVisitDrawing(
                drawingFromStrokes(
                  draft.drawingStrokes,
                  computeJournalPageHeight(
                    mergedJournal,
                    draft.drawingStrokes,
                    loaded.drawing?.h,
                  ),
                ),
              )?.strokes ?? savedDrawing
            : savedDrawing
          setDrawingStrokes(draftDrawing)
        } else {
          setJournal(loaded.journal ?? '')
          setBestFind(loaded.best_find ?? '')
          setWriteMode(resolveInitialWriteMode(searchParams))
          setDrawingStrokes(savedDrawing)
        }

        setSavedDrawingStrokes(savedDrawing)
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
  }, [user, visitId, searchParams])

  useEffect(() => {
    if (!visitId) return
    saveVisitJournalDraft(visitId, {
      journal,
      bestFind,
      promptIndex,
      writeMode,
      drawingStrokes,
    })
  }, [visitId, journal, bestFind, promptIndex, writeMode, drawingStrokes])

  useEffect(() => {
    let cancelled = false
    let objectUrl: string | null = null

    async function loadPreview() {
      if (photoFile) {
        objectUrl = URL.createObjectURL(photoFile)
        setPhotoPreviewUrl(objectUrl)
        return
      }

      if (removePhoto || !existingPhotoPath?.trim()) {
        setPhotoPreviewUrl(null)
        return
      }

      try {
        const signedUrl = await getVisitPhotoSignedUrl(existingPhotoPath)
        if (!cancelled) setPhotoPreviewUrl(signedUrl)
      } catch {
        if (!cancelled) setPhotoPreviewUrl(null)
      }
    }

    loadPreview()

    return () => {
      cancelled = true
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [photoFile, existingPhotoPath, removePhoto])

  useEffect(() => {
    if (loading || !visit) return

    if (location.hash === '#best-find') {
      bestFindRef.current?.focus()
      bestFindRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' })
      return
    }

    if (location.hash === '#photo') {
      photoInputRef.current?.focus()
      photoInputRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    }
  }, [loading, visit, location.hash])

  useEffect(() => {
    if (!hasUnsavedChanges || submitting) return

    function handleBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault()
      event.returnValue = ''
    }

    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => window.removeEventListener('beforeunload', handleBeforeUnload)
  }, [hasUnsavedChanges, submitting])

  function handleLeave() {
    if (!visit) return
    setLeaveConfirmOpen(false)
    navigate(`/passport/visits/${visit.id}`)
  }

  function handleBackClick() {
    if (hasUnsavedChanges && !submitting) {
      setLeaveConfirmOpen(true)
      return
    }
    handleLeave()
  }

  const handleDrawingChange = useCallback((next: VisitDrawingStroke[]) => {
    setDrawingStrokes(next)
  }, [])

  function handleJournalChange(value: string) {
    setJournal(value)
    if (savedJournal.trim() && !value.trim()) {
      setJournalExplicitlyCleared(true)
    } else if (value.trim()) {
      setJournalExplicitlyCleared(false)
    }
  }

  async function handlePhotoChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    setPhotoProcessing(true)
    setError(null)

    try {
      setPhotoFile(file)
      setRemovePhoto(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to process photo')
    } finally {
      setPhotoProcessing(false)
    }
  }

  function handleRemovePhoto() {
    setPhotoFile(null)
    setRemovePhoto(true)
    setPhotoPreviewUrl(null)
  }

  function handleAnotherPrompt() {
    if (!visit) return
    const prompts = getPromptsForShopType(visit.shop.shop_type)
    setPromptIndex((current) => nextPromptIndex(current, prompts.length))
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!user || !visit) return

    setSubmitting(true)
    setError(null)

    try {
      let nextPhotoPath = existingPhotoPath

      if (removePhoto && existingPhotoPath?.trim()) {
        await deleteVisitPhotoStorage(existingPhotoPath)
        nextPhotoPath = null
      }

      if (photoFile) {
        nextPhotoPath = await uploadVisitPhoto(user.id, visit.id, photoFile)
      }

      const journalToSave = resolveJournalForSave({
        journal,
        loadedJournal: savedJournal,
        journalExplicitlyCleared,
      })
      const nextDrawing = drawingFromStrokes(drawingStrokes, pageHeight)

      await updateVisitJournal({
        userId: user.id,
        visitId: visit.id,
        journal: journalToSave,
        bestFind: bestFind.trim() || null,
        photoPath: nextPhotoPath,
        drawing: nextDrawing,
      })

      trackJournalSaved({
        has_photo: Boolean(nextPhotoPath),
        has_best_find: Boolean(bestFind.trim()),
      })

      if (nextDrawing) {
        trackDrawingSaved({
          stroke_count_bucket: strokeCountBucket(nextDrawing.strokes.length),
        })
      }

      clearVisitJournalDraft(visit.id)
      navigate(`/passport/visits/${visit.id}`, { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save journal')
    } finally {
      setSubmitting(false)
    }
  }

  if (authLoading || (user && loading)) {
    return (
      <section className="page visit-write-page">
        <LiveStatus message="Loading…" />
      </section>
    )
  }

  if (!user || notFound || !visit || !visitId) {
    return <NotFoundPage />
  }

  const prompts = getPromptsForShopType(visit.shop.shop_type)
  const placeholder = prompts[promptIndex % prompts.length] ?? prompts[0]
  const sheetMode = writeMode === 'type' ? 'type' : 'draw'

  return (
    <section
      className={
        writeMode === 'draw'
          ? 'page visit-write-page visit-write-page--draw'
          : 'page visit-write-page'
      }
    >
      <PageMeta
        title="Write | Attyc Passport"
        description="Write in your private visit journal."
        path={`/passport/visits/${visit.id}/write`}
        noIndex
        noFollow
      />

      <div className="visit-write-page-top">
        <button type="button" className="back-link" onClick={handleBackClick}>
          &larr; Back to visit
        </button>

        <div
          className="visit-write-mode-toggle"
          role="group"
          aria-label="Entry mode"
        >
          <button
            type="button"
            className={
              writeMode === 'type'
                ? 'visit-write-mode-button visit-write-mode-button-active'
                : 'visit-write-mode-button'
            }
            aria-pressed={writeMode === 'type'}
            onClick={() => setWriteMode('type')}
          >
            Type
          </button>
          <button
            type="button"
            className={
              writeMode === 'draw'
                ? 'visit-write-mode-button visit-write-mode-button-active'
                : 'visit-write-mode-button'
            }
            aria-pressed={writeMode === 'draw'}
            onClick={() => setWriteMode('draw')}
          >
            Draw
          </button>
        </div>
      </div>

      <form className="visit-write-form" onSubmit={handleSubmit}>
        <div className="visit-sheet-stage">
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
              <h1 className="visit-sheet-shop-name">{visit.shop.name}</h1>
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
              mode={sheetMode}
              journal={journal}
              strokes={drawingStrokes}
              pageHeight={pageHeight}
              placeholder={placeholder}
              journalMaxLength={JOURNAL_MAX}
              onJournalChange={handleJournalChange}
              onStrokesChange={handleDrawingChange}
              onSwitchToType={() => setWriteMode('type')}
            />
          </article>

          {writeMode === 'type' ? (
            <button
              type="button"
              className="text-button visit-write-prompt-cycle"
              onClick={handleAnotherPrompt}
            >
              Another prompt
            </button>
          ) : null}
        </div>

        {writeMode === 'type' && journal.length >= JOURNAL_COUNTER_THRESHOLD ? (
          <p className="visit-write-char-counter" aria-live="polite">
            {journal.length.toLocaleString()} / {JOURNAL_MAX.toLocaleString()}
          </p>
        ) : null}

        <label className="field visit-write-best-find-field" id="best-find">
          <span className="visit-write-field-label">Best find</span>
          <input
            ref={bestFindRef}
            type="text"
            value={bestFind}
            maxLength={BEST_FIND_MAX}
            onChange={(event) => setBestFind(event.target.value)}
            placeholder="One line — a book, record, or moment"
          />
        </label>

        <div className="field visit-write-photo-field" id="photo">
          <span className="visit-write-field-label">Photo</span>
          {photoPreviewUrl ? (
            <div className="visit-write-photo-preview">
              <img
                src={photoPreviewUrl}
                alt="Visit photo preview"
                className="visit-write-photo-image"
                loading="lazy"
              />
              <button
                type="button"
                className="button button-secondary visit-write-photo-remove"
                onClick={handleRemovePhoto}
                disabled={photoProcessing || submitting}
              >
                Remove photo
              </button>
            </div>
          ) : (
            <label className="button button-secondary visit-write-photo-add">
              Add a photo
              <input
                ref={photoInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={photoProcessing || submitting}
                onChange={handlePhotoChange}
                hidden
              />
            </label>
          )}
          {photoProcessing ? <LiveStatus message="Processing photo…" /> : null}
          {photoPreviewUrl && !photoFile ? (
            <label className="text-button visit-write-photo-replace">
              Replace photo
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={photoProcessing || submitting}
                onChange={handlePhotoChange}
                hidden
              />
            </label>
          ) : null}
        </div>

        {error ? <LiveAlert message={error} /> : null}

        <div className="visit-write-actions">
          <button type="submit" className="button" disabled={submitting || photoProcessing}>
            {submitting ? 'Saving…' : 'Save'}
          </button>
          <p className="visit-write-privacy-note">Only you can see your journal.</p>
        </div>
      </form>

      {leaveConfirmOpen ? (
        <ConfirmDialog
          title="Leave without saving?"
          onClose={() => setLeaveConfirmOpen(false)}
        >
          <p className="form-help">Your draft is kept on this device.</p>
          <div className="form-actions">
            <button
              type="button"
              className="button button-secondary"
              onClick={() => setLeaveConfirmOpen(false)}
            >
              Keep writing
            </button>
            <button type="button" className="button" onClick={handleLeave}>
              Leave
            </button>
          </div>
        </ConfirmDialog>
      ) : null}
    </section>
  )
}
