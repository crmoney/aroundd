import { useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AuthPrompt } from '../components/AuthPrompt'
import { LiveAlert, LiveStatus } from '../components/LiveMessage'
import { PageMeta } from '../components/PageMeta'
import { ShopSearchStep } from '../components/ShopSearchStep'
import { isAdminEmail } from '../lib/admin'
import { trackPlaceAdded } from '../lib/analytics'
import { useAuth } from '../lib/auth'
import { ARCHIVED_SHOP_MESSAGE, BLOCKED_CHAIN_MESSAGE, isBlockedChainName } from '../lib/chainBlocklist'
import { createSessionToken, fetchPlaceDetails, type PlaceSuggestion } from '../lib/googlePlaces'
import { createShop, findShopByGooglePlaceId } from '../lib/shops'

export function AddPlacePage() {
  const navigate = useNavigate()
  const { user, loading: authLoading } = useAuth()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const sessionTokenRef = useRef(createSessionToken())
  const isAdmin = isAdminEmail(user?.email)

  async function handlePlaceSelect(suggestion: PlaceSuggestion) {
    if (!user || !isAdmin) {
      setError('Sign in with an admin account to add a place.')
      return
    }

    if (isBlockedChainName(suggestion.primaryText)) {
      setError(BLOCKED_CHAIN_MESSAGE)
      return
    }

    setLoading(true)
    setError(null)

    try {
      const existing = await findShopByGooglePlaceId(suggestion.placeId)
      if (existing) {
        if (existing.is_archived) {
          setError(ARCHIVED_SHOP_MESSAGE)
          return
        }
        navigate(`/places/${existing.id}`)
        return
      }

      const details = await fetchPlaceDetails(
        suggestion.placeId,
        suggestion.primaryText,
        sessionTokenRef.current,
      )

      if (isBlockedChainName(details.name)) {
        setError(BLOCKED_CHAIN_MESSAGE)
        return
      }

      sessionTokenRef.current = createSessionToken()

      const place = await createShop({
        name: details.name,
        address: details.address,
        lat: details.lat,
        lng: details.lng,
        city: details.city,
        state: details.state,
        phone: details.phone,
        hours: details.hours,
        website: details.website,
        google_place_id: details.placeId,
        created_by: user.id,
      })

      trackPlaceAdded(place.id)
      navigate(`/places/${place.id}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add this place')
    } finally {
      setLoading(false)
    }
  }

  return (
    <section className="page">
      <PageMeta
        title="Add a place | aroundd"
        description="Admin page for adding a place."
        path="/places/add"
        noIndex
      />
      <Link to="/" className="back-link">
        Home
      </Link>
      <h1>Add a place</h1>
      <p className="lead">
        Search for a business. Choosing a result saves its name, address, phone, website, and hours.
      </p>

      {authLoading ? <LiveStatus message="Checking sign-in…" /> : null}

      {!authLoading && !user ? (
        <AuthPrompt
          title="Sign in"
          description="Admin sign-in is required to add a place."
        />
      ) : null}

      {!authLoading && user && !isAdmin ? (
        <LiveAlert message="This account cannot add places." />
      ) : null}

      {!authLoading && isAdmin ? (
        <>
          <ShopSearchStep onSelect={handlePlaceSelect} />
          <LiveStatus message={loading ? 'Saving place…' : null} />
          <LiveAlert message={error} />
        </>
      ) : null}
    </section>
  )
}
