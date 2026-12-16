import { useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ManualShopForm, type ManualShopDraft } from '../components/ManualShopForm'
import { ShopSearchStep } from '../components/ShopSearchStep'
import { ShopTypeForm } from '../components/ShopTypeForm'
import { InventoryForm } from '../components/InventoryForm'
import { AuthPrompt } from '../components/AuthPrompt'
import { LiveAlert, LiveStatus } from '../components/LiveMessage'
import { useAuth } from '../lib/auth'
import {
  ARCHIVED_SHOP_MESSAGE,
  BLOCKED_CHAIN_MESSAGE,
  isBlockedChainName,
} from '../lib/chainBlocklist'
import {
  createSessionToken,
  fetchPlaceDetails,
  type PlaceDetails,
  type PlaceSuggestion,
} from '../lib/googlePlaces'
import {
  createShop,
  findShopByGooglePlaceId,
  uploadManualShopPhoto,
} from '../lib/shops'
import { requestImageModeration } from '../lib/moderateImage'
import { trackShopAdded } from '../lib/analytics'
import { usePhotoModerationNotice } from '../hooks/usePhotoModerationNotice'
import type { ShopInventory, ShopType } from '../types/database'

type Step = 'search' | 'manual' | 'shop-type' | 'inventory'

export function AddShopPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { user, loading: authLoading } = useAuth()
  const [step, setStep] = useState<Step>('search')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [placeDetails, setPlaceDetails] = useState<PlaceDetails | null>(null)
  const [manualDraft, setManualDraft] = useState<ManualShopDraft | null>(null)
  const [selectedShopType, setSelectedShopType] = useState<ShopType | null>(null)
  const sessionTokenRef = useRef(createSessionToken())
  const { onImageFlagged } = usePhotoModerationNotice()

  async function handlePlaceSelect(suggestion: PlaceSuggestion) {
    if (isBlockedChainName(suggestion.primaryText)) {
      setError(BLOCKED_CHAIN_MESSAGE)
      return
    }

    setLoading(true)
    setError(null)

    try {
      let existing: Awaited<ReturnType<typeof findShopByGooglePlaceId>> = null
      try {
        existing = await findShopByGooglePlaceId(suggestion.placeId)
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Could not check for an existing shop'
        throw new Error(`Shop lookup failed: ${message}`)
      }

      if (existing) {
        if (existing.is_archived) {
          setError(ARCHIVED_SHOP_MESSAGE)
          return
        }
        navigate(`/shops/${existing.id}?review=1`)
        return
      }

      let details: Awaited<ReturnType<typeof fetchPlaceDetails>>
      try {
        details = await fetchPlaceDetails(
          suggestion.placeId,
          suggestion.primaryText,
          sessionTokenRef.current,
        )
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Could not load place details from Google'
        throw new Error(`Place details failed: ${message}`)
      }

      if (isBlockedChainName(details.name)) {
        setError(BLOCKED_CHAIN_MESSAGE)
        return
      }

      sessionTokenRef.current = createSessionToken()
      setPlaceDetails(details)
      setManualDraft(null)
      setSelectedShopType(null)
      setStep('shop-type')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong')
    } finally {
      setLoading(false)
    }
  }

  function handleManualSubmit(draft: ManualShopDraft) {
    if (isBlockedChainName(draft.name)) {
      setError(BLOCKED_CHAIN_MESSAGE)
      return
    }

    setManualDraft(draft)
    setPlaceDetails(null)
    setSelectedShopType(null)
    setStep('shop-type')
    setError(null)
  }

  function handleShopTypeSubmit(shopType: ShopType) {
    setSelectedShopType(shopType)
    setStep('inventory')
    setError(null)
  }

  async function handleInventorySubmit(inventory: ShopInventory) {
    if (!user) {
      setError('Sign in to create a shop.')
      return
    }

    if (!selectedShopType) {
      setError('Choose a shop type before continuing.')
      return
    }

    setLoading(true)
    setError(null)

    try {
      if (placeDetails) {
        // Google Places terms: store place_id only — never persist Places photo URLs or files.
        const shop = await createShop({
          name: placeDetails.name,
          address: placeDetails.address,
          lat: placeDetails.lat,
          lng: placeDetails.lng,
          city: placeDetails.city,
          state: placeDetails.state,
          phone: placeDetails.phone,
          hours: placeDetails.hours,
          google_place_id: placeDetails.placeId,
          shop_type: selectedShopType,
          inventory,
          google_photo_url: null,
          website: null,
          created_by: user.id,
        })
        trackShopAdded(selectedShopType, inventory)
        navigate(`/shops/${shop.id}?review=1`)
        return
      }

      if (manualDraft) {
        const photoUrl = await uploadManualShopPhoto(manualDraft.photoFile)
        const shop = await createShop({
          name: manualDraft.name,
          address: manualDraft.address,
          lat: null,
          lng: null,
          city: null,
          state: null,
          phone: null,
          hours: null,
          google_place_id: null,
          shop_type: selectedShopType,
          inventory,
          google_photo_url: photoUrl,
          website: null,
          created_by: user.id,
        })
        requestImageModeration(
          {
            imageUrl: photoUrl,
            sourceType: 'shop_photo',
            sourceId: shop.id,
            uploadedBy: user.id,
          },
          onImageFlagged,
        )
        trackShopAdded(selectedShopType, inventory)
        navigate(`/shops/${shop.id}?review=1`)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create shop')
    } finally {
      setLoading(false)
    }
  }

  const shopPreview = placeDetails ?? manualDraft

  return (
    <section className="page add-shop-page">
      <Link to="/shops" className="back-link">
        &larr; Back to shops
      </Link>
      <h1>Add a shop</h1>
      <p className="lead">
        Know an independent bookstore or record shop other Attycans should know about? Add it to
        Attyc and help grow the community. Search for an existing shop to add a review or share
        your experience, or add a shop manually. Whether it&apos;s a well-known local favorite or
        a tiny hidden gem, your recommendation can help someone else find their next great browse.
      </p>

      {step === 'search' ? (
        <>
          <ShopSearchStep
            initialQuery={searchParams.get('q') ?? ''}
            onSelect={handlePlaceSelect}
            onManualFallback={() => {
              setStep('manual')
              setError(null)
            }}
          />
          <LiveStatus message={loading ? 'Loading shop details…' : null} />
          <LiveAlert message={error} />
        </>
      ) : null}

      {step === 'manual' ? (
        <ManualShopForm
          onSubmit={handleManualSubmit}
          onBack={() => {
            setStep('search')
            setError(null)
          }}
        />
      ) : null}

      {step === 'shop-type' && shopPreview ? (
        authLoading ? (
          <LiveStatus message="Checking sign-in status…" />
        ) : !user ? (
          <div className="auth-prompt">
            <AuthPrompt
              title="Sign in to add this shop"
              description="You need an account before a shop can be saved. Search and preview are available without signing in."
            />
            <button
              type="button"
              className="button button-secondary"
              onClick={() => {
                setStep(manualDraft ? 'manual' : 'search')
                setError(null)
              }}
            >
              Back
            </button>
          </div>
        ) : (
          <ShopTypeForm
            shopPreview={shopPreview}
            isManual={Boolean(manualDraft)}
            submitting={loading}
            error={error}
            onSubmit={handleShopTypeSubmit}
            onBack={() => {
              setStep(manualDraft ? 'manual' : 'search')
              setError(null)
            }}
          />
        )
      ) : null}

      {step === 'inventory' && shopPreview && selectedShopType ? (
        authLoading ? (
          <LiveStatus message="Checking sign-in status…" />
        ) : !user ? (
          <div className="auth-prompt">
            <AuthPrompt
              title="Sign in to add this shop"
              description="You need an account before a shop can be saved. Search and preview are available without signing in."
            />
            <button
              type="button"
              className="button button-secondary"
              onClick={() => {
                setStep('shop-type')
                setError(null)
              }}
            >
              Back
            </button>
          </div>
        ) : (
          <InventoryForm
            shopPreview={shopPreview}
            isManual={Boolean(manualDraft)}
            submitting={loading}
            error={error}
            onSubmit={handleInventorySubmit}
            onBack={() => {
              setStep('shop-type')
              setError(null)
            }}
          />
        )
      ) : null}
    </section>
  )
}
