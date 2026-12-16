import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { LogVisitDialog } from './LogVisitDialog'
import { LiveAlert } from './LiveMessage'
import { trackShopSaved } from '../lib/analytics'
import {
  getUserVisitCountForShop,
  isShopSaved,
  saveShop,
  unsaveShop,
} from '../lib/passport'
import type { Shop } from '../types/database'

type ShopPassportActionsProps = {
  shop: Shop
  userId: string | undefined
  authLoading: boolean
  onOpenReview: () => void
}

function BookmarkIcon({ filled }: { filled: boolean }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      aria-hidden="true"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="1.5"
    >
      <path d="M4 2.5h8v11l-4-2.75L4 13.5V2.5Z" strokeLinejoin="round" />
    </svg>
  )
}

export function ShopPassportActions({
  shop,
  userId,
  authLoading,
  onOpenReview,
}: ShopPassportActionsProps) {
  const navigate = useNavigate()
  const [visitCount, setVisitCount] = useState(0)
  const [saved, setSaved] = useState(false)
  const [loading, setLoading] = useState(false)
  const [saveLoading, setSaveLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)

  useEffect(() => {
    if (!userId) {
      setVisitCount(0)
      setSaved(false)
      return
    }

    let cancelled = false
    setLoading(true)
    setError(null)

    Promise.all([getUserVisitCountForShop(userId, shop.id), isShopSaved(userId, shop.id)])
      .then(([count, isSaved]) => {
        if (cancelled) return
        setVisitCount(count)
        setSaved(isSaved)
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load passport status')
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [userId, shop.id])

  function requireSignIn(action: () => void) {
    if (userId) {
      action()
      return
    }
    navigate(`/sign-in?redirect=${encodeURIComponent(`/shops/${shop.id}`)}`)
  }

  async function handleToggleSave() {
    if (!userId) return

    setSaveLoading(true)
    setError(null)

    try {
      if (saved) {
        await unsaveShop(userId, shop.id)
        setSaved(false)
      } else {
        await saveShop(userId, shop.id)
        trackShopSaved(shop.id, shop.shop_type)
        setSaved(true)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update saved shop')
    } finally {
      setSaveLoading(false)
    }
  }

  function handleVisitSuccess() {
    setVisitCount((count) => count + 1)
    setSaved(false)
  }

  const beenHereLabel = visitCount > 0 ? 'Been here ✓' : 'Been here'

  return (
    <div className="shop-passport-actions">
      <div className="shop-passport-actions-buttons">
        <button
          type="button"
          className="button"
          disabled={authLoading || loading}
          onClick={() => requireSignIn(() => setDialogOpen(true))}
        >
          {beenHereLabel}
        </button>
        <button
          type="button"
          className="button button-secondary shop-passport-save-button"
          disabled={authLoading || loading || saveLoading}
          aria-pressed={saved}
          onClick={() => requireSignIn(handleToggleSave)}
        >
          <BookmarkIcon filled={saved} />
          {saved ? 'Saved' : 'Want to go'}
        </button>
      </div>

      {error ? <LiveAlert message={error} /> : null}

      {dialogOpen && userId ? (
        <LogVisitDialog
          shop={shop}
          userId={userId}
          visitCount={visitCount}
          onClose={() => setDialogOpen(false)}
          onSuccess={handleVisitSuccess}
          onOpenReview={onOpenReview}
        />
      ) : null}
    </div>
  )
}
