import { useEffect, useRef } from 'react'
import { useAuth } from '../lib/auth'
import { followAuthor, getAlertPreferences } from '../lib/authorFollows'
import {
  clearPendingAuthorFollow,
  loadPendingAuthorFollow,
} from '../lib/pendingAuthorFollow'

type Options = {
  onNeedPreferences: () => void
}

/** After sign-in, complete a deferred author follow from sessionStorage. */
export function useCompletePendingAuthorFollow({ onNeedPreferences }: Options) {
  const { user, loading } = useAuth()
  const ranRef = useRef(false)

  useEffect(() => {
    if (loading || !user || ranRef.current) return
    const pending = loadPendingAuthorFollow()
    if (!pending) return

    ranRef.current = true
    void (async () => {
      try {
        await followAuthor(user.id, pending.displayName)
        const prefs = await getAlertPreferences(user.id)
        if (!prefs) {
          onNeedPreferences()
        }
      } finally {
        clearPendingAuthorFollow()
      }
    })()
  }, [loading, user, onNeedPreferences])
}
