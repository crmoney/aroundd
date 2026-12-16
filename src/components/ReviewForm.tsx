import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import type { ReviewDisplay } from '../lib/reviews'
import { getReviewPhotoPublicUrl } from '../lib/reviewPhotos'
import { resizeImageForUpload } from '../lib/resizeImage'
import { RATING_CATEGORIES } from '../lib/reviewScores'
import { getTagsForShopType, submitReview, updateReview } from '../lib/shops'
import { trackReviewEdited, trackReviewSubmitted } from '../lib/analytics'
import type { ReviewInput, Shop } from '../types/database'
import { usePhotoModerationNotice } from '../hooks/usePhotoModerationNotice'
import { PhotoModerationNotice } from './PhotoModerationNotice'
import { LiveAlert, LiveStatus } from './LiveMessage'
import { RatingButtonGroup } from './RatingButtonGroup'
import { TagPicker } from './TagPicker'
import type { RatingCategory } from '../lib/reviewScores'

type RatingValues = Record<RatingCategory, number | null>

const UNSET_RATINGS: RatingValues = {
  selection: null,
  atmosphere: null,
  pricing: null,
  staff: null,
}

type ReviewFormProps = {
  shop: Shop
  review?: ReviewDisplay
  initialTagIds?: string[]
  onSubmitted?: (options: { isEdit: boolean }) => void
  onCancel?: () => void
}

function ratingsFromReview(review: ReviewDisplay) {
  return {
    selection: review.selection,
    atmosphere: review.atmosphere,
    pricing: review.pricing,
    staff: review.staff,
  }
}

function formatReviewSubmitError(err: unknown): string {
  const message = err instanceof Error ? err.message : ''
  if (/rate limit exceeded/i.test(message)) {
    return "You've reached the review limit for this hour — please try again later"
  }
  return err instanceof Error ? err.message : 'Failed to submit review'
}

export function ReviewForm({
  shop,
  review,
  initialTagIds = [],
  onSubmitted,
  onCancel,
}: ReviewFormProps) {
  const isEditing = Boolean(review)
  const { user, loading } = useAuth()
  const [ratings, setRatings] = useState<RatingValues>(() =>
    review ? ratingsFromReview(review) : UNSET_RATINGS,
  )
  const [note, setNote] = useState(review?.note ?? '')
  const [tagIds, setTagIds] = useState<string[]>(initialTagIds)
  const [photoFile, setPhotoFile] = useState<File | null>(null)
  const [removePhoto, setRemovePhoto] = useState(false)
  const [photoProcessing, setPhotoProcessing] = useState(false)
  const [tags, setTags] = useState<Awaited<ReturnType<typeof getTagsForShopType>>>([])
  const [tagsLoading, setTagsLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)
  const { notice: photoModerationNotice, onImageFlagged } = usePhotoModerationNotice()

  const [previewUrl, setPreviewUrl] = useState<string | null>(null)

  useEffect(() => {
    if (!photoFile || removePhoto) {
      setPreviewUrl(null)
      return
    }

    const url = URL.createObjectURL(photoFile)
    setPreviewUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [photoFile, removePhoto])

  const existingPhotoUrl = useMemo(() => {
    if (removePhoto) return null
    if (previewUrl) return previewUrl
    if (review?.photoUrl) return review.photoUrl
    if (review?.photo_path) return getReviewPhotoPublicUrl(review.photo_path)
    return null
  }, [previewUrl, removePhoto, review?.photoUrl, review?.photo_path])

  useEffect(() => {
    setTagIds(initialTagIds)
  }, [initialTagIds])

  useEffect(() => {
    let cancelled = false

    getTagsForShopType(shop.shop_type)
      .then((loadedTags) => {
        if (!cancelled) setTags(loadedTags)
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load tags')
        }
      })
      .finally(() => {
        if (!cancelled) setTagsLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [shop.shop_type])

  if (loading || !user) {
    return <LiveStatus message="Checking sign-in status…" />
  }

  async function handlePhotoChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return

    setPhotoProcessing(true)
    setError(null)

    try {
      const resized = await resizeImageForUpload(file)
      setPhotoFile(resized)
      setRemovePhoto(false)
    } catch (err) {
      setPhotoFile(null)
      event.target.value = ''
      setError(err instanceof Error ? err.message : 'Failed to process photo')
    } finally {
      setPhotoProcessing(false)
    }
  }

  function handleRemovePhoto() {
    setPhotoFile(null)
    setRemovePhoto(true)
    setError(null)
  }

  const allRatingsSet = RATING_CATEGORIES.every(({ key }) => ratings[key] != null)

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    if (!user || !allRatingsSet) return

    setSubmitting(true)
    setError(null)

    const input: ReviewInput = {
      selection: ratings.selection!,
      atmosphere: ratings.atmosphere!,
      pricing: ratings.pricing!,
      staff: ratings.staff!,
      note,
      tagIds,
      photoFile,
      removePhoto,
    }

    try {
      const imageOptions = photoFile ? { onImageFlagged } : undefined
      if (isEditing && review) {
        await updateReview(
          review.id,
          shop.id,
          user.id,
          input,
          review.photo_path,
          imageOptions,
        )
        trackReviewEdited(shop.id)
      } else {
        await submitReview(shop.id, user.id, input, imageOptions)
        trackReviewSubmitted(shop.id)
      }
      setSuccess(true)
      onSubmitted?.({ isEdit: isEditing })
    } catch (err) {
      setError(formatReviewSubmitError(err))
    } finally {
      setSubmitting(false)
    }
  }

  if (success) {
    return (
      <div className="form-success-panel">
        <h2>{isEditing ? 'Review updated' : 'Thanks for your review!'}</h2>
        <p>
          {isEditing
            ? `Your changes to ${shop.name} have been saved.`
            : `Your ratings and notes have been saved for ${shop.name}.`}
        </p>
        <PhotoModerationNotice message={photoModerationNotice} />
      </div>
    )
  }

  const hadExistingPhoto = Boolean(review?.photo_path || review?.photoUrl)

  return (
    <form className="review-form-card" onSubmit={handleSubmit}>
      <header className="review-form-card-header">
        <h2>{isEditing ? 'Edit your review' : 'Add your review'}</h2>
        <p className="form-help">
          {isEditing ? (
            `Update your ratings and notes for ${shop.name}.`
          ) : (
            <>
              Rate {shop.name} on four things Attycans care about.{' '}
              <Link to="/methodology" className="text-link">
                How ratings work &rarr;
              </Link>
            </>
          )}
        </p>
      </header>

      <div className="review-form-ratings">
        {RATING_CATEGORIES.map(({ key, label, description }) => (
          <RatingButtonGroup
            key={key}
            name={`review-${key}`}
            label={label}
            description={description}
            value={ratings[key]}
            onChange={(value) => setRatings((current) => ({ ...current, [key]: value }))}
          />
        ))}
      </div>

      <label className="field review-form-field">
        <span>Notes (optional)</span>
        <textarea
          rows={4}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder="What stood out? Any tips for fellow Attycans?"
        />
      </label>

      <fieldset className="fieldset review-form-fieldset">
        <legend>Tags</legend>
        {tagsLoading ? (
          <LiveStatus message="Loading tags…" />
        ) : (
          <TagPicker tags={tags} selectedIds={tagIds} onChange={setTagIds} />
        )}
      </fieldset>

      <div className="field review-form-field">
        <span>Add a photo (optional)</span>
        {existingPhotoUrl ? (
          <div className="review-form-photo-preview">
            <img
              src={existingPhotoUrl}
              alt="Selected review photo preview"
              className="review-form-existing-photo"
              loading="lazy"
            />
            <button
              type="button"
              className="button button-secondary review-form-photo-remove"
              onClick={handleRemovePhoto}
              disabled={photoProcessing || submitting}
            >
              Remove photo
            </button>
          </div>
        ) : (
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            disabled={photoProcessing}
            onChange={handlePhotoChange}
          />
        )}
        {photoProcessing ? (
          <LiveStatus message="Processing photo…" />
        ) : existingPhotoUrl ? (
          <p className="form-help">
            {photoFile
              ? 'This photo will be uploaded when you save.'
              : 'Upload a new file below to replace this photo.'}
          </p>
        ) : hadExistingPhoto && removePhoto ? (
          <p className="form-help">The photo will be removed when you save.</p>
        ) : null}
        {existingPhotoUrl ? (
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            disabled={photoProcessing}
            onChange={handlePhotoChange}
            className="review-form-photo-replace"
          />
        ) : null}
      </div>

      <LiveAlert message={error} />

      <div className="review-form-submit-row">
        <button
          type="submit"
          className="button"
          disabled={submitting || photoProcessing || !allRatingsSet}
        >
          {submitting
            ? isEditing
              ? 'Saving…'
              : 'Submitting…'
            : isEditing
              ? 'Save changes'
              : 'Submit review'}
        </button>
        {!allRatingsSet ? (
          <p className="form-help review-form-submit-hint">Rate all four to submit</p>
        ) : null}
        {onCancel ? (
          <button
            type="button"
            className="button button-secondary"
            onClick={onCancel}
            disabled={submitting || photoProcessing}
          >
            Cancel
          </button>
        ) : null}
      </div>
    </form>
  )
}
