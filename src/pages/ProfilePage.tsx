import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { followUser, isFollowingUser, unfollowUser } from '../lib/follows'
import { getDisplayName, getProfile, getUserReviews, type ProfileReview } from '../lib/profiles'
import { ProfileAuthorAlertsSection } from '../components/profile/ProfileAuthorAlertsSection'
import { PhotoModerationNotice } from '../components/PhotoModerationNotice'
import { LiveAlert, LiveStatus } from '../components/LiveMessage'
import { usePhotoModerationNotice } from '../hooks/usePhotoModerationNotice'

function formatDate(isoDate: string): string {
  return new Date(isoDate).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}

function ProfileReviewCard({ review }: { review: ProfileReview }) {
  return (
    <article className="profile-review-card">
      <header className="profile-review-card-header">
        <Link to={`/shops/${review.shop_id}`} className="profile-review-shop-link">
          {review.shop_name}
        </Link>
        <time dateTime={review.created_at}>{formatDate(review.created_at)}</time>
      </header>
      <p className="profile-review-score">Overall score: {review.overall_score.toFixed(1)} / 5</p>
      {review.note ? <p className="profile-review-note">{review.note}</p> : null}
    </article>
  )
}

export function ProfilePage() {
  const { userId } = useParams<{ userId: string }>()
  const { user: currentUser } = useAuth()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [displayName, setDisplayName] = useState('Anonymous')
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null)
  const [bio, setBio] = useState<string | null>(null)
  const [reviews, setReviews] = useState<ProfileReview[]>([])
  const [isFollowing, setIsFollowing] = useState(false)
  const [followStatusLoading, setFollowStatusLoading] = useState(false)
  const [followActionLoading, setFollowActionLoading] = useState(false)
  const [followError, setFollowError] = useState<string | null>(null)
  const { notice: photoModerationNotice } = usePhotoModerationNotice()

  const isOwner = Boolean(currentUser && userId && currentUser.id === userId)
  const canFollow = Boolean(currentUser && userId && !isOwner)

  useEffect(() => {
    if (!userId) return

    let cancelled = false
    setLoading(true)
    setError(null)

    Promise.all([getProfile(userId), getUserReviews(userId)])
      .then(([profile, userReviews]) => {
        if (cancelled) return
        setDisplayName(getDisplayName(profile))
        setAvatarUrl(profile?.avatar_url ?? null)
        setBio(profile?.bio ?? null)
        setReviews(userReviews)
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load profile')
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [userId])

  useEffect(() => {
    if (!canFollow || !currentUser || !userId) {
      setIsFollowing(false)
      setFollowStatusLoading(false)
      setFollowError(null)
      return
    }

    let cancelled = false
    setFollowStatusLoading(true)
    setFollowError(null)

    isFollowingUser(currentUser.id, userId)
      .then((following) => {
        if (!cancelled) setIsFollowing(following)
      })
      .catch((err) => {
        if (!cancelled) {
          setFollowError(err instanceof Error ? err.message : 'Failed to load follow status')
        }
      })
      .finally(() => {
        if (!cancelled) setFollowStatusLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [canFollow, currentUser, userId])

  async function handleFollowToggle() {
    if (!currentUser || !userId || !canFollow) return

    setFollowActionLoading(true)
    setFollowError(null)

    try {
      if (isFollowing) {
        await unfollowUser(currentUser.id, userId)
        setIsFollowing(false)
      } else {
        await followUser(currentUser.id, userId)
        setIsFollowing(true)
      }
    } catch (err) {
      setFollowError(err instanceof Error ? err.message : 'Something went wrong. Please try again.')
    } finally {
      setFollowActionLoading(false)
    }
  }

  if (!userId) {
    return (
      <section className="page profile-page">
        <h1>Profile not found</h1>
      </section>
    )
  }

  if (loading) {
    return (
      <section className="page profile-page">
        <LiveStatus message="Loading profile…" />
      </section>
    )
  }

  if (error) {
    return (
      <section className="page profile-page">
        <h1>Profile</h1>
        <LiveAlert message={error} />
      </section>
    )
  }

  return (
    <section className="page profile-page">
      <PhotoModerationNotice message={photoModerationNotice} />
      <div className="profile-header">
        {avatarUrl ? (
          <img src={avatarUrl} alt={`${displayName}'s avatar`} className="profile-avatar" />
        ) : (
          <div className="profile-avatar profile-avatar-placeholder" aria-hidden="true">
            {displayName.charAt(0).toUpperCase()}
          </div>
        )}

        <div className="profile-header-content">
          <h1>{displayName}</h1>
          {bio ? <p className="profile-bio">{bio}</p> : null}
          {isOwner ? (
            <Link to="/profile/edit" className="button button-secondary">
              Edit profile
            </Link>
          ) : canFollow ? (
            <div className="profile-follow-actions">
              <button
                type="button"
                className={isFollowing ? 'button button-secondary' : 'button'}
                onClick={() => void handleFollowToggle()}
                disabled={followStatusLoading || followActionLoading}
              >
                {followActionLoading
                  ? isFollowing
                    ? 'Unfollowing…'
                    : 'Following…'
                  : isFollowing
                    ? 'Unfollow'
                    : 'Follow'}
              </button>
              <LiveAlert message={followError} />
            </div>
          ) : null}
        </div>
      </div>

      {isOwner ? <ProfileAuthorAlertsSection userId={userId} /> : null}

      <section className="profile-reviews">
        <h2>Reviews</h2>
        {reviews.length === 0 ? (
          <p className="reviews-empty">No reviews yet.</p>
        ) : (
          <div className="profile-review-list">
            {reviews.map((review) => (
              <ProfileReviewCard key={review.id} review={review} />
            ))}
          </div>
        )}
      </section>
    </section>
  )
}
