import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { trackAuthorFollow, trackAuthorUnfollow } from '../../lib/analytics'
import { useAuth } from '../../lib/auth'
import {
  followAuthor,
  getAlertPreferences,
  isFollowingAuthor,
  unfollowAuthor,
} from '../../lib/authorFollows'
import { authorKey } from '../../lib/authorNormalize'
import { savePendingAuthorFollow } from '../../lib/pendingAuthorFollow'
import { AlertPreferencesDialog } from './AlertPreferencesDialog'

type AuthorFollowButtonProps = {
  displayName: string
  compact?: boolean
}

export function AuthorFollowButton({ displayName, compact }: AuthorFollowButtonProps) {
  const { user, loading: authLoading } = useAuth()
  const navigate = useNavigate()
  const [following, setFollowing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [prefsDialogOpen, setPrefsDialogOpen] = useState(false)

  const refresh = useCallback(async () => {
    if (!user) {
      setFollowing(false)
      return
    }
    setBusy(true)
    try {
      setFollowing(await isFollowingAuthor(user.id, displayName))
    } catch {
      setFollowing(false)
    } finally {
      setBusy(false)
    }
  }, [user, displayName])

  useEffect(() => {
    if (authLoading) return
    void refresh()
  }, [authLoading, refresh])

  async function handleToggle() {
    setError(null)
    if (!user) {
      savePendingAuthorFollow({
        displayName,
        returnPath: `${window.location.pathname}${window.location.search}`,
      })
      navigate(
        `/sign-in?redirect=${encodeURIComponent(`${window.location.pathname}${window.location.search}`)}`,
      )
      return
    }

    setBusy(true)
    try {
      if (following) {
        await unfollowAuthor(user.id, authorKey(displayName))
        trackAuthorUnfollow()
        setFollowing(false)
        return
      }

      await followAuthor(user.id, displayName)
      trackAuthorFollow()
      setFollowing(true)

      const prefs = await getAlertPreferences(user.id)
      if (!prefs) {
        setPrefsDialogOpen(true)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update follow')
    } finally {
      setBusy(false)
    }
  }

  const label = following ? 'Following ✓' : 'Follow'

  return (
    <>
      <button
        type="button"
        className={compact ? 'text-button author-follow-button' : 'button button-secondary author-follow-button'}
        disabled={busy || authLoading}
        aria-pressed={following}
        onClick={() => void handleToggle()}
      >
        {busy ? '…' : label}
      </button>
      {error ? (
        <span className="author-follow-error" role="alert">
          {error}
        </span>
      ) : null}
      {prefsDialogOpen && user ? (
        <AlertPreferencesDialog
          userId={user.id}
          onClose={() => setPrefsDialogOpen(false)}
          onSaved={() => setPrefsDialogOpen(false)}
        />
      ) : null}
    </>
  )
}
