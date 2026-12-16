import { useState } from 'react'
import { RATING_CATEGORIES } from '../lib/reviewScores'
import type { ReviewDisplay, ShopReviewsData } from '../lib/reviews'
import { getDisplayName } from '../lib/profiles'
import { ProfileLink } from './ProfileLink'
import { ReportContent } from './ReportContent'
import { ReviewPhotoViewer } from './ReviewPhotoViewer'
import { ScoreBar } from './ScoreBar'
import { ShopDetailSectionHeading } from './ShopDetailSectionHeading'

type ShopReviewsDisplayProps = {
  data: ShopReviewsData
  shopId: string
  shopName: string
  currentUserId?: string | null
  onEditReview?: (review: ReviewDisplay) => void
  onScrollToReview?: () => void
  onWriteReview?: () => void
  writeReviewLabel?: string
}

function formatReviewDate(isoDate: string): string {
  return new Date(isoDate).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}

function formatReviewScores(review: ReviewDisplay): string {
  return RATING_CATEGORIES.map(({ key, label }) => `${label.toUpperCase()} ${review[key]}`).join(
    ' · ',
  )
}

function ReviewCard({
  review,
  shopId,
  shopName,
  canEdit,
  onEditReview,
}: {
  review: ReviewDisplay
  shopId: string
  shopName: string
  canEdit: boolean
  onEditReview?: (review: ReviewDisplay) => void
}) {
  const [expandedPhoto, setExpandedPhoto] = useState(false)
  const reviewerName = getDisplayName(review.author)
  const photoAlt = `Photo from ${reviewerName}'s review of ${shopName}`

  return (
    <article className="review-card">
      <header className="review-card-header">
        <div className="review-card-header-row">
          <div className="review-card-author">
            <ProfileLink userId={review.user_id} profile={review.author} />
          </div>
          <div className="review-card-header-meta">
            <time dateTime={review.created_at}>{formatReviewDate(review.created_at)}</time>
            {canEdit ? (
              <button
                type="button"
                className="text-button review-card-edit"
                onClick={() => onEditReview?.(review)}
              >
                Edit
              </button>
            ) : null}
            <ReportContent
              contentType="review"
              contentId={review.id}
              shopId={shopId}
              authorUserId={review.user_id}
            />
          </div>
        </div>
        <p className="review-card-scores">{formatReviewScores(review)}</p>
      </header>

      {review.note ? <p className="review-card-note">{review.note}</p> : null}

      {review.tags.length > 0 ? (
        <div className="review-card-tags">
          {review.tags.map((tag) => (
            <span key={tag.id} className="shop-meta-badge">
              {tag.label}
            </span>
          ))}
        </div>
      ) : null}

      {review.photoUrl ? (
        <>
          <button
            type="button"
            className="review-card-photo-button"
            onClick={() => setExpandedPhoto(true)}
          >
            <img
              src={review.photoUrl}
              alt={photoAlt}
              className="review-card-photo"
              loading="lazy"
            />
          </button>
          {expandedPhoto ? (
            <ReviewPhotoViewer
              src={review.photoUrl}
              alt={photoAlt}
              onClose={() => setExpandedPhoto(false)}
            />
          ) : null}
        </>
      ) : null}
    </article>
  )
}

export function ShopReviewsDisplay({
  data,
  shopId,
  shopName,
  currentUserId,
  onEditReview,
  onScrollToReview,
  onWriteReview,
  writeReviewLabel = 'Write a review',
}: ShopReviewsDisplayProps) {
  const { reviews, shopTags, averages } = data

  if (reviews.length === 0) {
    return (
      <section className="shop-reviews" aria-labelledby="shop-reviews-heading">
        <ShopDetailSectionHeading title="Reviews" id="shop-reviews-heading" />
        <p className="reviews-empty">
          No reviews yet —{' '}
          {onScrollToReview ? (
            <button type="button" className="text-button reviews-empty-cta" onClick={onScrollToReview}>
              be the first!
            </button>
          ) : (
            'be the first!'
          )}
        </p>
      </section>
    )
  }

  return (
    <section className="shop-reviews" aria-labelledby="shop-reviews-heading">
      <ShopDetailSectionHeading title="Reviews" id="shop-reviews-heading" />
      <p className="form-help">
        {reviews.length} review{reviews.length === 1 ? '' : 's'}
      </p>

      {averages ? (
        <div className="score-summary">
          <h3>Community scores</h3>
          {RATING_CATEGORIES.map(({ key, label }) => (
            <ScoreBar key={key} label={label} value={averages[key]} />
          ))}
        </div>
      ) : null}

      {shopTags.length > 0 && reviews.length > 1 ? (
        <div className="shop-tags-summary">
          <h3>Tags mentioned</h3>
          <div className="tag-picker">
            {shopTags.map((tag) => (
              <span key={tag.id} className="tag-chip tag-chip-readonly">
                {tag.label}
              </span>
            ))}
          </div>
        </div>
      ) : null}

      <div className="review-list">
        <h3>Individual reviews</h3>
        {reviews.map((review) => (
          <ReviewCard
            key={review.id}
            review={review}
            shopId={shopId}
            shopName={shopName}
            canEdit={Boolean(currentUserId && review.user_id === currentUserId)}
            onEditReview={onEditReview}
          />
        ))}
      </div>

      {onWriteReview ? (
        <div className="review-list-cta">
          <button type="button" className="button button-secondary" onClick={onWriteReview}>
            {writeReviewLabel}
          </button>
        </div>
      ) : null}
    </section>
  )
}
