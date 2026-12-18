import { Fragment } from 'react'
import { Link } from 'react-router-dom'
import {
  formatEventCardDateTime,
  formatEventListTime,
  eventStubParts,
} from '../lib/eventDateTime'
import { shouldShowEventPeopleLine } from '../lib/eventImport'
import { formatEventPriceLabel } from '../lib/eventPrice'
import { SHOP_EVENT_TYPE_LABELS } from '../lib/eventTypes'
import type { ShopEventWithShop } from '../lib/eventTypes'

type EventTicketCardProps = {
  event: ShopEventWithShop
  className?: string
  /** Detail page header: date stub + time only (title lives in page H1). */
  variant?: 'full' | 'detail-header'
}

function formatShopLocation(event: ShopEventWithShop): string {
  const city = event.shop.city?.trim()
  const state = event.shop.state?.trim()
  if (city && state) return `${city}, ${state}`
  return city ?? state ?? ''
}

export function EventTicketCard({
  event,
  className,
  variant = 'full',
}: EventTicketCardProps) {
  const stub = eventStubParts(event.starts_at, event.timezone)
  const cancelled = event.status === 'cancelled'
  const people = event.people.filter(Boolean)
  const priceLabel = formatEventPriceLabel(event.is_free, event.price_text)
  const metaParts = [
    formatEventCardDateTime(event.starts_at, event.timezone),
    SHOP_EVENT_TYPE_LABELS[event.event_type],
    priceLabel === 'Free' ? null : priceLabel,
  ].filter((part): part is string => Boolean(part))
  const showPeople = variant === 'full' && shouldShowEventPeopleLine(event.title, people)
  const staticCard = className?.includes('event-ticket-card-static')
  const detailHeader = variant === 'detail-header'
  const location = formatShopLocation(event)
  const timeLabel = formatEventListTime(event.starts_at, event.ends_at, event.timezone)
  const classes = [
    'event-ticket-card',
    cancelled ? 'event-ticket-card-cancelled' : null,
    detailHeader ? 'event-ticket-card-detail-header' : null,
    className,
  ]
    .filter(Boolean)
    .join(' ')

  const body = detailHeader ? (
    <>
      <div className="event-ticket-stub" aria-hidden="true">
        <span className="event-ticket-stub-month">{stub.month}</span>
        <span className="event-ticket-stub-day">{stub.day}</span>
        <span className="event-ticket-stub-weekday">{stub.weekday}</span>
      </div>
      <div className="event-ticket-perforation" aria-hidden="true">
        <span className="event-ticket-notch event-ticket-notch-top" />
        <span className="event-ticket-notch event-ticket-notch-bottom" />
      </div>
      <div className="event-ticket-body event-ticket-body-detail-header">
        <p className="event-ticket-detail-time">{timeLabel}</p>
      </div>
      {cancelled ? (
        <span className="event-ticket-cancelled-stamp" aria-label="Cancelled">
          CANCELLED
        </span>
      ) : null}
    </>
  ) : (
    <>
      <div className="event-ticket-stub" aria-hidden="true">
        <span className="event-ticket-stub-month">{stub.month}</span>
        <span className="event-ticket-stub-day">{stub.day}</span>
        <span className="event-ticket-stub-weekday">{stub.weekday}</span>
      </div>
      <div className="event-ticket-perforation" aria-hidden="true">
        <span className="event-ticket-notch event-ticket-notch-top" />
        <span className="event-ticket-notch event-ticket-notch-bottom" />
      </div>
      <div className="event-ticket-body">
        <h3 className="event-ticket-title">{event.title}</h3>
        {showPeople ? (
          <p className="event-ticket-people">
            with{' '}
            {people.map((person, index) => (
              <Fragment key={person}>
                {index > 0 ? ', ' : null}
                <span>{person}</span>
              </Fragment>
            ))}
          </p>
        ) : null}
        <p className="event-ticket-shop">
          {staticCard ? (
            <>
              <span>{event.shop.name}</span>
              {location ? (
                <span className="event-ticket-shop-location"> · {location}</span>
              ) : null}
            </>
          ) : (
            <Link to={`/places/${event.shop.id}`} className="event-ticket-shop-link">
              <span>{event.shop.name}</span>
              {location ? (
                <span className="event-ticket-shop-location"> · {location}</span>
              ) : null}
            </Link>
          )}
        </p>
        <p className="event-ticket-meta">
          {metaParts.map((part, index) => (
            <Fragment key={index}>
              {index > 0 ? (
                <span className="event-ticket-meta-sep" aria-hidden="true">
                  {' '}
                  ·{' '}
                </span>
              ) : null}
              <span>{part}</span>
            </Fragment>
          ))}
          {priceLabel === 'Free' ? (
            <>
              {metaParts.length > 0 ? (
                <span className="event-ticket-meta-sep" aria-hidden="true">
                  {' '}
                  ·{' '}
                </span>
              ) : null}
              <span className="badge">Free</span>
            </>
          ) : null}
        </p>
      </div>
      {cancelled ? (
        <span className="event-ticket-cancelled-stamp" aria-label="Cancelled">
          CANCELLED
        </span>
      ) : null}
    </>
  )

  if (staticCard || detailHeader) {
    return <div className={classes}>{body}</div>
  }

  return (
    <div className={classes}>
      <Link
        to={`/events/${event.id}`}
        className="event-ticket-card-stretch"
        aria-label={`${event.title} at ${event.shop.name}`}
      />
      {body}
    </div>
  )
}
