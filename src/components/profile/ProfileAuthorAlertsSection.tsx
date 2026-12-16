import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertPreferencesDialog } from '../authors/AlertPreferencesDialog'
import { authorSlug } from '../../lib/authorNormalize'
import {
  listAuthorFollows,
  getAlertPreferences,
  setEmailAlerts,
  unfollowAuthor,
  upsertAlertPreferences,
  type AlertPreferences,
  type AuthorFollow,
} from '../../lib/authorFollows'
import { trackAuthorUnfollow } from '../../lib/analytics'

const RADIUS_OPTIONS = [10, 25, 50, 100] as const

type ProfileAuthorAlertsSectionProps = {
  userId: string
}

export function ProfileAuthorAlertsSection({ userId }: ProfileAuthorAlertsSectionProps) {
  const [follows, setFollows] = useState<AuthorFollow[]>([])
  const [prefs, setPrefs] = useState<AlertPreferences | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [areaDialogOpen, setAreaDialogOpen] = useState(false)
  const [busyKey, setBusyKey] = useState<string | null>(null)

  const reload = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [followRows, prefRow] = await Promise.all([
        listAuthorFollows(userId),
        getAlertPreferences(userId),
      ])
      setFollows(followRows)
      setPrefs(prefRow)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load author follows')
    } finally {
      setLoading(false)
    }
  }, [userId])

  useEffect(() => {
    void reload()
  }, [reload])

  async function handleUnfollow(authorKeyValue: string) {
    setBusyKey(authorKeyValue)
    try {
      await unfollowAuthor(userId, authorKeyValue)
      trackAuthorUnfollow()
      await reload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to unfollow')
    } finally {
      setBusyKey(null)
    }
  }

  async function handleRadiusChange(miles: number) {
    if (!prefs) return
    try {
      await upsertAlertPreferences(userId, {
        area_label: prefs.area_label,
        area_lat: prefs.area_lat,
        area_lng: prefs.area_lng,
        radius_miles: miles,
        email_alerts: prefs.email_alerts,
      })
      await reload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update radius')
    }
  }

  async function handleEmailToggle(checked: boolean) {
    try {
      if (prefs) {
        await setEmailAlerts(userId, checked)
      } else {
        setAreaDialogOpen(true)
        return
      }
      await reload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update email setting')
    }
  }

  return (
    <section className="profile-author-alerts" aria-labelledby="profile-authors-heading">
      <h2 id="profile-authors-heading">Authors you follow</h2>
      {loading ? <p>Loading…</p> : null}
      {error ? <p role="alert">{error}</p> : null}

      {!loading && follows.length === 0 ? (
        <p className="profile-author-empty">
          Follow authors from event pages to get updates.{' '}
          <Link to="/events">Browse events</Link>
        </p>
      ) : null}

      {follows.length > 0 ? (
        <ul className="profile-author-follow-list">
          {follows.map((follow) => (
            <li key={follow.author_key}>
              <Link to={`/authors/${authorSlug(follow.author_name)}`}>{follow.author_name}</Link>
              <button
                type="button"
                className="text-button"
                disabled={busyKey === follow.author_key}
                onClick={() => void handleUnfollow(follow.author_key)}
              >
                Unfollow
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      <div className="profile-alert-prefs">
        <h3>Event alerts</h3>
        {prefs?.area_label ? (
          <p>
            Area: {prefs.area_label}{' '}
            <button type="button" className="text-button" onClick={() => setAreaDialogOpen(true)}>
              Change
            </button>
          </p>
        ) : (
          <p>
            No alert area set.{' '}
            <button type="button" className="text-button" onClick={() => setAreaDialogOpen(true)}>
              Set area
            </button>
          </p>
        )}

        <label className="field">
          <span>Radius</span>
          <select
            value={prefs?.radius_miles ?? 25}
            disabled={!prefs}
            onChange={(event) => void handleRadiusChange(Number(event.target.value))}
          >
            {RADIUS_OPTIONS.map((miles) => (
              <option key={miles} value={miles}>
                {miles} miles
              </option>
            ))}
          </select>
        </label>

        <label className="field events-filter-checkbox">
          <input
            type="checkbox"
            checked={Boolean(prefs?.email_alerts)}
            onChange={(event) => void handleEmailToggle(event.target.checked)}
          />
          <span>Email me when they have an event nearby</span>
        </label>
      </div>

      {areaDialogOpen ? (
        <AlertPreferencesDialog
          userId={userId}
          onClose={() => setAreaDialogOpen(false)}
          onSaved={() => {
            setAreaDialogOpen(false)
            void reload()
          }}
        />
      ) : null}
    </section>
  )
}
