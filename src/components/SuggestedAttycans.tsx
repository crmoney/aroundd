import { Link } from 'react-router-dom'
import { LiveAlert } from './LiveMessage'
import { getDisplayName } from '../lib/profiles'
import type { SuggestedUser } from '../lib/follows'

type SuggestedAttycansProps = {
  users: SuggestedUser[]
  variant: 'prominent' | 'compact'
  followingUserIds: Set<string>
  followErrors: Record<string, string>
  onFollow: (user: SuggestedUser) => void
}

function formatActivityCount(count: number): string {
  if (count === 1) return '1 post'
  return `${count} posts`
}

function SuggestedAttycanCard({
  user,
  variant,
  following,
  followError,
  onFollow,
}: {
  user: SuggestedUser
  variant: 'prominent' | 'compact'
  following: boolean
  followError: string | null
  onFollow: () => void
}) {
  const displayName = getDisplayName({ display_name: user.display_name })
  const avatarClassName =
    variant === 'compact'
      ? 'suggested-attycan-avatar suggested-attycan-avatar-compact'
      : 'suggested-attycan-avatar'

  return (
    <article
      className={
        variant === 'compact'
          ? 'suggested-attycan-card suggested-attycan-card-compact'
          : 'suggested-attycan-card'
      }
    >
      <Link to={`/profile/${user.user_id}`} className="suggested-attycan-profile-link">
        {user.avatar_url ? (
          <img src={user.avatar_url} alt={`${displayName}'s avatar`} className={avatarClassName} />
        ) : (
          <div className={`${avatarClassName} suggested-attycan-avatar-placeholder`} aria-hidden="true">
            {displayName.charAt(0).toUpperCase()}
          </div>
        )}
        <span className="suggested-attycan-name">{displayName}</span>
        {variant === 'prominent' ? (
          <span className="suggested-attycan-activity">{formatActivityCount(user.activity_count)}</span>
        ) : null}
      </Link>
      <button
        type="button"
        className={variant === 'compact' ? 'button button-secondary suggested-attycan-follow-btn-compact' : 'button suggested-attycan-follow-btn'}
        onClick={onFollow}
        disabled={following}
      >
        {following ? 'Following…' : 'Follow'}
      </button>
      <LiveAlert className="form-error suggested-attycan-error" message={followError} />
    </article>
  )
}

export function SuggestedAttycans({
  users,
  variant,
  followingUserIds,
  followErrors,
  onFollow,
}: SuggestedAttycansProps) {
  if (users.length === 0) return null

  const title = 'Suggested Attycans to follow'
  const listClassName =
    variant === 'compact'
      ? 'suggested-attycans-list suggested-attycans-list-compact'
      : 'suggested-attycans-list suggested-attycans-list-prominent'

  return (
    <section
      className={
        variant === 'compact'
          ? 'suggested-attycans suggested-attycans-compact'
          : 'suggested-attycans suggested-attycans-prominent'
      }
      aria-label={title}
    >
      <h2 className="suggested-attycans-heading">{title}</h2>
      <div className={listClassName}>
        {users.map((user) => (
          <SuggestedAttycanCard
            key={user.user_id}
            user={user}
            variant={variant}
            following={followingUserIds.has(user.user_id)}
            followError={followErrors[user.user_id] ?? null}
            onFollow={() => onFollow(user)}
          />
        ))}
      </div>
    </section>
  )
}
