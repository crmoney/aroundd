import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { AuthPrompt } from '../components/AuthPrompt'
import { PageMeta } from '../components/PageMeta'
import { ReviewForm } from '../components/ReviewForm'
import { ShopStructuredData } from '../components/ShopStructuredData'
import { ShareShopButton } from '../components/ShareShopButton'
import { ShopPassportActions } from '../components/ShopPassportActions'
import { ReportShopClosed } from '../components/ReportShopClosed'
import { ShopComments } from '../components/ShopComments'
import { ShopDetailSkeleton } from '../components/LoadingState'
import { ShopReviewsDisplay } from '../components/ShopReviewsDisplay'
import { ShopMediaThumbnail } from '../components/home/ShopMediaThumbnail'
import { ShopTodayHours } from '../components/ShopTodayHours'
import { PhotoModerationNotice } from '../components/PhotoModerationNotice'
import { LiveAlert, LiveStatus } from '../components/LiveMessage'
import { useAuth } from '../lib/auth'
import { usePhotoModerationNotice } from '../hooks/usePhotoModerationNotice'
import { getShopReviews, type ReviewDisplay, type ShopReviewsData } from '../lib/reviews'
import { resolveShopCoverPhoto } from '../lib/shopCoverPhoto'
import { getShopById } from '../lib/shops'
import { ShopMetaBadges } from '../components/ShopMetaBadges'
import { ShopSpecialtyBadges } from '../components/ShopSpecialtyBadges'
import { getShopTypeLabel } from '../lib/shopLabels'
import type { Shop } from '../types/database'
import { DEFAULT_OG_IMAGE } from '../lib/site'
import { formatShopAddress } from '../lib/shopAddress'
import { normalizeShopWebsite } from '../lib/shopWebsite'
import { EventTicketCard } from '../components/EventTicketCard'
import { getUpcomingEventsForShop } from '../lib/events'
import type { ShopEventWithShop } from '../lib/eventTypes'

function formatShopLocation(shop: Shop): string {
  return [shop.city, shop.state].filter(Boolean).join(', ') || 'Location unknown'
}

function shopMetaDescription(shop: Shop): string {
  const location = formatShopLocation(shop)
  return `${getShopTypeLabel(shop.shop_type)} in ${location}. Read community ratings and reviews from fellow Attycans on Attyc.`
}

function shopMetaTitle(shop: Shop): string {
  return `${shop.name} — ${formatShopLocation(shop)} | Attyc`
}

export function ShopDetailPage() {
  const { shopId } = useParams<{ shopId: string }>()
  const { user, loading: authLoading } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const [shop, setShop] = useState<Shop | null>(null)
  const [reviewsData, setReviewsData] = useState<ShopReviewsData | null>(null)
  const [editingReview, setEditingReview] = useState<ReviewDisplay | null>(null)
  const [loading, setLoading] = useState(true)
  const [reviewsLoading, setReviewsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [reviewsError, setReviewsError] = useState<string | null>(null)
  const [shopEvents, setShopEvents] = useState<ShopEventWithShop[]>([])
  const reviewSectionRef = useRef<HTMLElement>(null)
  const didAutoScrollReviewRef = useRef(false)
  const pendingReviewScrollRef = useRef(false)
  const { notice: photoModerationNotice } = usePhotoModerationNotice()

  const showReviewForm = searchParams.get('review') === '1'
  const userReview =
    user && reviewsData
      ? reviewsData.reviews.find((review) => review.user_id === user.id) ?? null
      : null
  const showForm = editingReview != null || (showReviewForm && userReview == null)

  const loadReviews = useCallback(async (id: string) => {
    setReviewsLoading(true)
    setReviewsError(null)

    try {
      const data = await getShopReviews(id)
      setReviewsData(data)
    } catch (err) {
      setReviewsError(err instanceof Error ? err.message : 'Failed to load reviews')
      setReviewsData(null)
    } finally {
      setReviewsLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!shopId) return

    let cancelled = false
    setLoading(true)
    setError(null)

    getShopById(shopId)
      .then((result) => {
        if (cancelled) return
        if (!result || result.is_archived) {
          setError('Shop not found')
          setShop(null)
          return
        }
        setShop(result)
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load shop')
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [shopId])

  useEffect(() => {
    if (!shopId) return
    loadReviews(shopId)
  }, [shopId, loadReviews])

  useEffect(() => {
    if (!shopId) return

    let cancelled = false
    getUpcomingEventsForShop(shopId, 5)
      .then((events) => {
        if (!cancelled) setShopEvents(events)
      })
      .catch(() => {
        if (!cancelled) setShopEvents([])
      })

    return () => {
      cancelled = true
    }
  }, [shopId])

  function handleReviewSubmitted({ isEdit }: { isEdit: boolean }) {
    if (shopId) {
      loadReviews(shopId)
    }
    if (isEdit) {
      setEditingReview(null)
    }
  }

  const scrollToReviewSection = useCallback(() => {
    reviewSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [])

  function handleEditReview(review: ReviewDisplay) {
    setEditingReview(review)
    if (searchParams.has('review')) {
      setSearchParams({}, { replace: true })
    }
    requestAnimationFrame(scrollToReviewSection)
  }

  function handleCancelEdit() {
    setEditingReview(null)
  }

  function handleOpenReviewForm() {
    setEditingReview(null)
    setSearchParams({ review: '1' })
  }

  function handleWriteReviewClick() {
    if (!user) {
      scrollToReviewSection()
      return
    }

    if (userReview) {
      handleEditReview(userReview)
      return
    }

    pendingReviewScrollRef.current = true
    handleOpenReviewForm()
  }

  useEffect(() => {
    if (!pendingReviewScrollRef.current || !showForm) return
    pendingReviewScrollRef.current = false
    requestAnimationFrame(scrollToReviewSection)
  }, [showForm, scrollToReviewSection])

  useEffect(() => {
    if (!showReviewForm || didAutoScrollReviewRef.current) return
    if (loading || reviewsLoading || authLoading) return

    didAutoScrollReviewRef.current = true

    if (userReview) {
      setSearchParams({}, { replace: true })
      return
    }

    requestAnimationFrame(scrollToReviewSection)
  }, [
    showReviewForm,
    loading,
    reviewsLoading,
    authLoading,
    userReview,
    scrollToReviewSection,
    setSearchParams,
  ])

  if (loading) {
    return (
      <section className="page shop-detail-page">
        <PageMeta
          title="Shop | Attyc"
          description="View shop details, community ratings, and reviews on Attyc."
          path={`/shops/${shopId ?? ''}`}
        />
        <Link to="/shops" className="back-link">
          &larr; Back to shops
        </Link>
        <ShopDetailSkeleton />
      </section>
    )
  }

  if (error || !shop) {
    return (
      <section className="page shop-detail-page">
        <PageMeta
          title="Shop not found | Attyc"
          description="This shop could not be found on Attyc."
          path={`/shops/${shopId ?? ''}`}
          noIndex
        />
        <Link to="/shops" className="back-link">
          &larr; Back to shops
        </Link>
        <h1>Shop not found</h1>
        <p className="lead">{error ?? 'This shop could not be loaded.'}</p>
      </section>
    )
  }

  const shopClosed = shop.is_closed === true
  const reviewButtonLabel = userReview ? 'Edit your review' : 'Write a review'
  const shopWebsite = normalizeShopWebsite(shop.website)
  const latestReviewPhotoUrl =
    reviewsData?.reviews.find((review) => review.photoUrl)?.photoUrl ?? null
  const coverPhoto = resolveShopCoverPhoto(shop, latestReviewPhotoUrl)

  return (
    <section className="page shop-detail-page">
      <PageMeta
        title={shopMetaTitle(shop)}
        description={shopMetaDescription(shop)}
        path={`/shops/${shop.id}`}
        image={coverPhoto.url ?? DEFAULT_OG_IMAGE}
        noIndex={shopClosed}
      />
      {!shopClosed && !reviewsLoading ? (
        <ShopStructuredData shop={shop} reviewsData={reviewsData} />
      ) : null}
      <Link to="/shops" className="back-link">
        &larr; Back to shops
      </Link>

      <PhotoModerationNotice message={photoModerationNotice} />

      {shopClosed ? (
        <p className="shop-closed-banner" role="status">
          This shop has been reported as permanently closed.
        </p>
      ) : null}

      <div className="shop-detail-header">
        <div className="shop-detail-photo-wrap">
          <ShopMediaThumbnail
            shopType={shop.shop_type}
            photoUrl={coverPhoto.url}
            alt={shop.name}
            className="shop-detail-photo"
          />
          {coverPhoto.credit ? (
            <p className="shop-detail-photo-credit">Photo: {coverPhoto.credit}</p>
          ) : null}
        </div>
        <div>
          <div className="shop-detail-title-row">
            <h1>{shop.name}</h1>
            <div className="shop-detail-header-actions">
              {!shopClosed ? (
                <>
                  <button type="button" className="button button-secondary" onClick={handleWriteReviewClick}>
                    {reviewButtonLabel}
                  </button>
                  <ShopPassportActions
                    shop={shop}
                    userId={user?.id}
                    authLoading={authLoading}
                    onOpenReview={handleWriteReviewClick}
                  />
                </>
              ) : null}
              <ShareShopButton shop={shop} />
            </div>
          </div>
          <p className="shop-detail-address">
            {formatShopAddress({ address: shop.address, city: shop.city, state: shop.state })}
          </p>
          {shopWebsite ? (
            <p className="shop-detail-website">
              <a href={shopWebsite} target="_blank" rel="noopener noreferrer">
                Visit website
              </a>
            </p>
          ) : null}
          <div className="shop-meta">
            <ShopMetaBadges shopType={shop.shop_type} inventory={shop.inventory} />
          </div>
          <ShopSpecialtyBadges
            specialties={shop.specialties ?? []}
            className="shop-detail-specialties"
          />
          {shop.phone || shop.email ? (
            <div className="shop-detail-contact">
              {shop.phone ? (
                <a href={`tel:${shop.phone.replace(/\s/g, '')}`}>{shop.phone}</a>
              ) : null}
              {shop.email ? (
                <a href={`mailto:${shop.email}`}>{shop.email}</a>
              ) : null}
            </div>
          ) : null}
          <ShopTodayHours hours={shop.hours} />
        </div>
      </div>

      {shopEvents.length > 0 ? (
        <section className="shop-upcoming-events" aria-labelledby="shop-upcoming-events-heading">
          <div className="shop-upcoming-events-header">
            <h2 id="shop-upcoming-events-heading">Upcoming events</h2>
            <Link to={`/events?shop=${shop.id}`} className="shop-upcoming-events-see-all">
              See all
            </Link>
          </div>
          <ul className="shop-upcoming-events-list">
            {shopEvents.map((event) => (
              <li key={event.id}>
                <EventTicketCard event={event} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {reviewsLoading ? (
        <div className="reviews-loading">
          <div className="loading-spinner loading-spinner-inline" aria-hidden="true" />
          <LiveStatus message="Loading reviews…" />
        </div>
      ) : reviewsError ? (
        <LiveAlert message={reviewsError} />
      ) : reviewsData ? (
        <ShopReviewsDisplay
          data={reviewsData}
          shopId={shop.id}
          shopName={shop.name}
          currentUserId={user?.id}
          onEditReview={handleEditReview}
          onScrollToReview={shopClosed ? undefined : handleWriteReviewClick}
          onWriteReview={shopClosed ? undefined : handleWriteReviewClick}
          writeReviewLabel={reviewButtonLabel}
        />
      ) : null}

      {!shopClosed ? (
        <section
          className="shop-detail-review-section"
          ref={reviewSectionRef}
          aria-label="Write a review"
        >
          {!authLoading && !user ? (
            <AuthPrompt
              title="Sign in to write a review"
              description="Create an account or sign in to share your ratings and notes about this shop."
            />
          ) : null}

          {user ? (
            showForm ? (
              <div className="review-panel">
                <ReviewForm
                  key={editingReview?.id ?? 'new-review'}
                  shop={shop}
                  review={editingReview ?? undefined}
                  initialTagIds={editingReview ? editingReview.tags.map((tag) => tag.id) : []}
                  onSubmitted={handleReviewSubmitted}
                  onCancel={editingReview ? handleCancelEdit : undefined}
                />
              </div>
            ) : null
          ) : null}
        </section>
      ) : null}

      <ShopComments shopId={shop.id} />

      {!shopClosed && user ? <ReportShopClosed shopId={shop.id} /> : null}
    </section>
  )
}
