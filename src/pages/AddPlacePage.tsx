import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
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
import { listTowns, type Town } from '../lib/towns'

function safeQuickAddReturn(value: string | null): string | null {
  if (!value || !value.startsWith('/admin/quick-add') || value.startsWith('//')) return null
  return value
}

export function AddPlacePage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { user, loading: authLoading } = useAuth()
  const [towns, setTowns] = useState<Town[]>([])
  const [townSlug, setTownSlug] = useState(searchParams.get('town') ?? '')
  const [neighborhood, setNeighborhood] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const sessionTokenRef = useRef(createSessionToken())
  const isAdmin = isAdminEmail(user?.email)
  const returnTo = safeQuickAddReturn(searchParams.get('return'))
  const searchQuery = searchParams.get('q') ?? ''
  const town = towns.find((item) => item.slug === townSlug) ?? null
  const bias = useMemo(
    () => (town ? { lat: town.lat, lng: town.lng } : undefined),
    [town],
  )

  useEffect(() => {
    if (!isAdmin) return
    let cancelled = false
    listTowns()
      .then((rows) => {
        if (!cancelled) setTowns(rows)
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load towns')
      })
    return () => {
      cancelled = true
    }
  }, [isAdmin])

  async function handlePlaceSelect(suggestion: PlaceSuggestion) {
    if (!user || !isAdmin) {
      setError('Sign in with an admin account to add a place.')
      return
    }
    if (!townSlug) {
      setError('Choose a town first.')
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
        navigate(returnTo ? `${returnTo}?place=${existing.id}` : `/places/${existing.id}`)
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
        town: townSlug,
        neighborhood: neighborhood.trim() || null,
      })

      trackPlaceAdded(place.id)
      navigate(returnTo ? `${returnTo}?place=${place.id}` : `/places/${place.id}`)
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
      <Link to={returnTo ?? '/admin/places'} className="back-link">
        {returnTo ? 'Quick add' : 'Places'}
      </Link>
      <h1>Add a place</h1>
      <p className="lead">
        Choose a town, then search for a business. Choosing a result saves its name, address, phone, website, and hours.
      </p>

      {authLoading ? <LiveStatus message="Checking sign-in…" /> : null}

      {!authLoading && !user ? (
        <AuthPrompt title="Sign in" description="Admin sign-in is required to add a place." />
      ) : null}

      {!authLoading && user && !isAdmin ? (
        <LiveAlert message="This account cannot add places." />
      ) : null}

      {!authLoading && isAdmin ? (
        <>
          <label className="field">
            <span>Town</span>
            <select value={townSlug} onChange={(event) => setTownSlug(event.target.value)} required>
              <option value="">Choose a town</option>
              {towns.map((item) => (
                <option key={item.slug} value={item.slug}>
                  {item.name}, {item.state}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Neighborhood</span>
            <input
              value={neighborhood}
              onChange={(event) => setNeighborhood(event.target.value)}
              placeholder="Optional"
            />
          </label>
          {town ? (
            <ShopSearchStep bias={bias} initialQuery={searchQuery} onSelect={handlePlaceSelect} />
          ) : null}
          <LiveStatus message={loading ? 'Saving place…' : null} />
          <LiveAlert message={error} />
        </>
      ) : null}
    </section>
  )
}
