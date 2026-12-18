import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { EventStructuredData } from '../components/EventStructuredData'
import { OpenInGoogleMapsLink } from '../components/OpenInGoogleMapsLink'
import { EventTicketCard } from '../components/EventTicketCard'
import { LiveAlert, LiveStatus } from '../components/LiveMessage'
import { PageMeta } from '../components/PageMeta'
import { ShareEventButton } from '../components/ShareEventButton'
import {
  trackEventOutboundClick,
  trackEventView,
} from '../lib/analytics'
import {
  formatEventDetailDateTimeRange,
  formatEventSeoShortDate,
  isEventPast,
} from '../lib/eventDateTime'
import { downloadEventIcs } from '../lib/eventIcs'
import { formatEventPriceLabel } from '../lib/eventPrice'
import { getEventById } from '../lib/events'
import { eventTypeLabel } from '../lib/eventTypes'
import type { ShopEventWithShop } from '../lib/eventTypes'
import { formatShopAddress } from '../lib/shopAddress'
import { NotFoundPage } from './NotFoundPage'

export function EventDetailPage() {
  const { slugOrId } = useParams<{ slugOrId: string }>()
  const eventId = slugOrId
  const [event, setEvent] = useState<ShopEventWithShop | null>(null)
  const [loadedId, setLoadedId] = useState<string | null>(null)
  const loading = loadedId !== eventId
  const [notFound, setNotFound] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!eventId) return

    let cancelled = false

    getEventById(eventId)
      .then((loaded) => {
        if (cancelled) return
        setError(null)
        if (!loaded || loaded.shop.is_archived) {
          setNotFound(true)
          setEvent(null)
          return
        }
        setNotFound(false)
        setEvent(loaded)
        trackEventView({ event_type: loaded.event_type })
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load event')
        }
      })
      .finally(() => {
        if (!cancelled) setLoadedId(eventId)
      })

    return () => {
      cancelled = true
    }
  }, [eventId])

  if (loading) {
    return (
      <section className="page event-detail-page">
        <LiveStatus message="Loading event…" />
      </section>
    )
  }

  if (notFound || !event || !eventId) {
    return <NotFoundPage />
  }

  const past = isEventPast(event.starts_at, event.ends_at)
  const cancelled = event.status === 'cancelled'
  const people = event.people.filter(Boolean)
  const priceLabel = formatEventPriceLabel(event.is_free, event.price_text)
  const address = formatShopAddress({
    address: event.shop.address,
    city: event.shop.city,
    state: event.shop.state,
  })
  const seoDate = formatEventSeoShortDate(event.starts_at, event.timezone)
  const pageTitle = `${event.title} at ${event.shop.name} · ${seoDate} | aroundd`
  const description =
    event.description?.trim() ||
    `${eventTypeLabel(event.event_type)} at ${event.shop.name} in ${event.shop.city ?? 'your city'}.`

  return (
    <section className="page event-detail-page">
      <PageMeta
        title={pageTitle}
        description={description}
        path={`/events/${event.id}`}
        noIndex={past}
      />
      <EventStructuredData event={event} />

      <Link to="/events" className="back-link">
        &larr; All events
      </Link>

      {past ? (
        <p className="event-detail-banner event-detail-banner-past" role="status">
          This event has passed
        </p>
      ) : null}
      {cancelled ? (
        <p className="event-detail-banner event-detail-banner-cancelled" role="status">
          This event was cancelled
        </p>
      ) : null}

      <div className="event-detail-header-card">
        <EventTicketCard
          event={event}
          className="event-ticket-card-static"
          variant="detail-header"
        />
      </div>

      <div className="event-detail-main">
        <h1>{event.title}</h1>
        {people.length > 0 ? (
          <ul className="event-detail-people-list">
            {people.map((person) => (
              <li key={person}>{person}</li>
            ))}
          </ul>
        ) : null}
        <p className="event-detail-datetime">
          {formatEventDetailDateTimeRange(event.starts_at, event.ends_at, event.timezone)}
        </p>
        <p className="event-detail-meta">
          {eventTypeLabel(event.event_type)}
          {priceLabel === 'Free' ? (
            <>
              {' · '}
              <span className="badge">Free</span>
            </>
          ) : priceLabel ? (
            ` · ${priceLabel}`
          ) : (
            ''
          )}
        </p>

        {event.description?.trim() ? (
          <div className="event-detail-description">{event.description}</div>
        ) : null}

        <div className="event-detail-shop-block">
          <h2 className="event-detail-shop-heading">At {event.shop.name}</h2>
          <p>{address}</p>
          <p>
            <Link to={`/places/${event.shop.id}`}>{event.shop.name}</Link>
          </p>
          <p>
            <OpenInGoogleMapsLink
              name={event.shop.name}
              address={address}
              googlePlaceId={event.shop.google_place_id}
            />
          </p>
        </div>

        <div className="event-detail-actions">
          {event.event_url?.trim() ? (
            <a
              href={event.event_url}
              className="button"
              target="_blank"
              rel="noopener noreferrer"
              onClick={() =>
                trackEventOutboundClick({
                  event_type: event.event_type,
                  has_people: people.length > 0,
                })
              }
            >
              Tickets &amp; details
            </a>
          ) : null}
          <button
            type="button"
            className="button button-secondary"
            onClick={() => downloadEventIcs(event)}
          >
            Add to calendar
          </button>
          <ShareEventButton
            eventId={event.id}
            title={event.title}
            shopName={event.shop.name}
          />
        </div>
      </div>

      {error ? <LiveAlert message={error} /> : null}
    </section>
  )
}
