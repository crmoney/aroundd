import { useEffect, useState } from 'react'
import { Helmet } from 'react-helmet-async'
import { Link, useParams } from 'react-router-dom'
import { EventTicketCard } from '../components/EventTicketCard'
import { LiveStatus } from '../components/LiveMessage'
import { OpenInGoogleMapsLink } from '../components/OpenInGoogleMapsLink'
import { PageMeta } from '../components/PageMeta'
import { ShareShopButton } from '../components/ShareShopButton'
import { ShopTodayHours } from '../components/ShopTodayHours'
import { getUpcomingEventsForShop } from '../lib/events'
import type { ShopEventWithShop } from '../lib/eventTypes'
import { formatShopAddress } from '../lib/shopAddress'
import { getShopById } from '../lib/shops'
import { normalizeShopWebsite } from '../lib/shopWebsite'
import { absoluteUrl } from '../lib/site'
import { getTownBySlug, townLabel, type Town } from '../lib/towns'
import type { Shop } from '../types/database'

function placeLocation(place: Shop): string {
  return [place.city, place.state].filter(Boolean).join(', ')
}

function PlaceStructuredData({ place }: { place: Shop }) {
  const jsonLd: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'LocalBusiness',
    name: place.name,
    url: absoluteUrl(`/places/${place.id}`),
    address: {
      '@type': 'PostalAddress',
      streetAddress: place.address,
      addressLocality: place.city ?? undefined,
      addressRegion: place.state ?? undefined,
      addressCountry: 'US',
    },
    telephone: place.phone ?? undefined,
  }

  if (place.lat != null && place.lng != null) {
    jsonLd.geo = {
      '@type': 'GeoCoordinates',
      latitude: place.lat,
      longitude: place.lng,
    }
  }

  const website = normalizeShopWebsite(place.website)
  if (website) jsonLd.sameAs = website

  return (
    <Helmet>
      <script type="application/ld+json">{JSON.stringify(jsonLd)}</script>
    </Helmet>
  )
}

export function PlaceDetailPage() {
  const { placeId } = useParams<{ placeId: string }>()
  const [place, setPlace] = useState<Shop | null>(null)
  const [events, setEvents] = useState<ShopEventWithShop[]>([])
  const [loadedId, setLoadedId] = useState<string | null>(null)
  const loading = loadedId !== placeId
  const [error, setError] = useState<string | null>(null)
  const [town, setTown] = useState<Town | null>(null)

  useEffect(() => {
    if (!placeId) return
    let cancelled = false

    getShopById(placeId)
      .then((result) => {
        if (cancelled) return
        setError(null)
        if (!result || result.is_archived) {
          setPlace(null)
          setError('Place not found')
          return
        }
        setPlace(result)
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load place')
        }
      })
      .finally(() => {
        if (!cancelled) setLoadedId(placeId)
      })

    return () => {
      cancelled = true
    }
  }, [placeId])

  useEffect(() => {
    if (!placeId) return
    let cancelled = false
    getUpcomingEventsForShop(placeId, 5)
      .then((rows) => {
        if (!cancelled) setEvents(rows)
      })
      .catch(() => {
        if (!cancelled) setEvents([])
      })
    return () => {
      cancelled = true
    }
  }, [placeId])

  useEffect(() => {
    if (!place?.town) return
    let cancelled = false
    getTownBySlug(place.town)
      .then((loaded) => {
        if (!cancelled) setTown(loaded)
      })
      .catch(() => {
        if (!cancelled) setTown(null)
      })
    return () => {
      cancelled = true
    }
  }, [place])

  const backHref = town ? `/${town.slug}` : place?.town ? `/${place.town}` : '/'
  const backLabel = town ? townLabel(town) : 'All towns'

  if (loading) {
    return (
      <section className="page">
        <PageMeta title="Place | aroundd" description="Place details on aroundd." path={`/places/${placeId ?? ''}`} />
        <LiveStatus message="Loading place…" />
      </section>
    )
  }

  if (error || !place) {
    return (
      <section className="page">
        <PageMeta
          title="Place not found | aroundd"
          description="This place could not be found."
          path={`/places/${placeId ?? ''}`}
          noIndex
        />
        <Link to="/" className="back-link">
          All towns
        </Link>
        <h1>Place not found</h1>
        <p className="lead">{error ?? 'This place could not be loaded.'}</p>
      </section>
    )
  }

  const location = placeLocation(place)
  const website = normalizeShopWebsite(place.website)
  const address = formatShopAddress(place)

  return (
    <section className="page">
      <PageMeta
        title={`${place.name}${location ? ` — ${location}` : ''} | aroundd`}
        description={`${place.name}${location ? ` in ${location}` : ''}. Hours, contact, and upcoming events.`}
        path={`/places/${place.id}`}
        noIndex={place.is_closed}
      />
      {!place.is_closed ? <PlaceStructuredData place={place} /> : null}

      <Link to={backHref} className="back-link">
        {backLabel}
      </Link>

      {place.is_closed ? <p className="notice">This place is marked closed.</p> : null}

      <div className="detail-title-row">
        <h1>{place.name}</h1>
        <ShareShopButton shop={place} />
      </div>
      <p>{address}</p>
      {place.phone ? (
        <p>
          <a href={`tel:${place.phone.replace(/\s/g, '')}`}>{place.phone}</a>
        </p>
      ) : null}
      {place.email ? (
        <p>
          <a href={`mailto:${place.email}`}>{place.email}</a>
        </p>
      ) : null}
      {website ? (
        <p>
          <a href={website} target="_blank" rel="noopener noreferrer">
            Website
          </a>
        </p>
      ) : null}
      <p>
        <OpenInGoogleMapsLink
          name={place.name}
          address={place.address}
          googlePlaceId={place.google_place_id}
        />
      </p>
      <ShopTodayHours hours={place.hours} />

      {events.length > 0 ? (
        <section className="detail-section">
          <h2>Upcoming events</h2>
          <ul className="place-list">
            {events.map((event) => (
              <li key={event.id}>
                <EventTicketCard event={event} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </section>
  )
}
