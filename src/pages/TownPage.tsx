import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { OpenInGoogleMapsLink } from '../components/OpenInGoogleMapsLink'
import { PageMeta } from '../components/PageMeta'
import { ShopTodayHours } from '../components/ShopTodayHours'
import { LiveAlert, LiveStatus } from '../components/LiveMessage'
import { formatShopAddress } from '../lib/shopAddress'
import { listPlacesForTown } from '../lib/shops'
import type { Town } from '../lib/towns'
import type { Shop } from '../types/database'

type TownPageProps = {
  town: Town
}

export function TownPage({ town }: TownPageProps) {
  const [places, setPlaces] = useState<Shop[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)

    listPlacesForTown(town)
      .then((rows) => {
        if (!cancelled) setPlaces(rows)
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load places')
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [town])

  return (
    <>
      <PageMeta
        title={`${town.label} | aroundd`}
        description={`Places in ${town.label}.`}
        path={`/${town.slug}`}
      />
      <header
        className="town-hero"
        style={{ backgroundImage: `url(${town.hero})` }}
      >
        <div className="town-hero-overlay" aria-hidden="true" />
        <div className="town-hero-copy">
          <h1>{town.name}</h1>
          <p>What&apos;s happening, where to go, and how to find your people.</p>
        </div>
      </header>
      <section className="page town-page">

      {loading ? <LiveStatus message="Loading places…" /> : null}
      {error ? <LiveAlert message={error} /> : null}

      {!loading && !error && places.length === 0 ? (
        <p>No places listed in {town.label} yet.</p>
      ) : null}

      {places.length > 0 ? (
        <ul className="place-list">
          {places.map((place) => (
            <li key={place.id} className="place-card">
              <h2>
                <Link to={`/places/${place.id}`}>{place.name}</Link>
              </h2>
              <p>{formatShopAddress(place)}</p>
              {place.phone ? (
                <p>
                  <a href={`tel:${place.phone.replace(/\s/g, '')}`}>{place.phone}</a>
                </p>
              ) : null}
              <ShopTodayHours hours={place.hours} />
              <p>
                <OpenInGoogleMapsLink
                  name={place.name}
                  address={place.address}
                  googlePlaceId={place.google_place_id}
                />
              </p>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
    </>
  )
}
