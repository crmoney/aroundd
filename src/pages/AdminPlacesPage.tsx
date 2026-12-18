import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { AdminGate } from '../components/AdminGate'
import { AdminNav } from '../components/AdminNav'
import { LiveAlert, LiveStatus } from '../components/LiveMessage'
import { PageMeta } from '../components/PageMeta'
import { listPlaces } from '../lib/shops'
import { listTowns, townLabel, type Town } from '../lib/towns'
import type { Shop } from '../types/database'

export function AdminPlacesPage() {
  const [places, setPlaces] = useState<Shop[]>([])
  const [towns, setTowns] = useState<Town[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    Promise.all([listPlaces(), listTowns()])
      .then(([placeRows, townRows]) => {
        if (cancelled) return
        setPlaces(placeRows)
        setTowns(townRows)
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load places')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const townName = (slug: string | null) => {
    const town = towns.find((item) => item.slug === slug)
    return town ? townLabel(town) : slug || 'No town'
  }

  return (
    <AdminGate>
      <section className="page">
        <PageMeta title="Places | aroundd" description="Admin places." path="/admin/places" noIndex />
        <AdminNav />
        <div className="hub-section-header">
          <h1>Places</h1>
          <Link className="button" to="/places/add">
            Add a place
          </Link>
        </div>
        {loading ? <LiveStatus message="Loading places…" /> : null}
        {error ? <LiveAlert message={error} /> : null}
        {!loading && places.length === 0 ? <p>No places saved yet.</p> : null}
        <ul className="hub-list">
          {places.map((place) => (
            <li key={place.id} className="hub-row">
              <h2>
                <Link to={`/places/${place.id}`}>{place.name}</Link>
              </h2>
              <p className="hub-meta">
                {townName(place.town)}
                {place.neighborhood ? ` · ${place.neighborhood}` : ''}
              </p>
            </li>
          ))}
        </ul>
      </section>
    </AdminGate>
  )
}
