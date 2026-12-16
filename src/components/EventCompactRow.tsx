import { Link } from 'react-router-dom'
import { AuthorNameLink } from './authors/AuthorNameLink'
import { formatEventListTime } from '../lib/eventDateTime'
import { formatEventPriceLabel } from '../lib/eventPrice'
import { SHOP_EVENT_TYPE_LABELS } from '../lib/eventTypes'
import type { ShopEventWithShop } from '../lib/eventTypes'

type EventCompactRowProps = {
  event: ShopEventWithShop
  showPeople?: boolean
}

function formatLocation(event: ShopEventWithShop): string {
  const city = event.shop.city?.trim()
  return city ? `${event.shop.name} · ${city}` : event.shop.name
}

function EventCompactRowInner({ event, showPeople }: EventCompactRowProps) {
  const priceLabel = formatEventPriceLabel(event.is_free, event.price_text)
  const timeLabel = formatEventListTime(event.starts_at, event.ends_at, event.timezone)
  const cancelled = event.status === 'cancelled'
  const people = event.people.filter(Boolean)

  const main = (
    <>
      <div className="event-compact-stub" aria-hidden="true">
        <span className="event-compact-stub-time">{timeLabel}</span>
      </div>
      <div className="event-compact-body">
        <h3 className="event-compact-title">{event.title}</h3>
        <p className="event-compact-meta">
          <span>{formatLocation(event)}</span>
          <span className="event-compact-meta-sep" aria-hidden="true">
            {' · '}
          </span>
          <span>{SHOP_EVENT_TYPE_LABELS[event.event_type]}</span>
          {priceLabel ? (
            <>
              <span className="event-compact-meta-sep" aria-hidden="true">
                {' · '}
              </span>
              <span>{priceLabel}</span>
            </>
          ) : null}
        </p>
      </div>
      {cancelled ? (
        <span className="event-compact-cancelled" aria-label="Cancelled">
          Cancelled
        </span>
      ) : null}
    </>
  )

  if (showPeople && people.length > 0) {
    return (
      <div className={`event-compact-row${cancelled ? ' event-compact-row-cancelled' : ''}`}>
        <Link to={`/events/${event.id}`} className="event-compact-row-main">
          {main}
        </Link>
        <p className="event-compact-people">
          {people.map((person, index) => (
            <span key={`${person}-${index}`}>
              {index > 0 ? ', ' : null}
              <AuthorNameLink name={person} />
            </span>
          ))}
        </p>
      </div>
    )
  }

  return (
    <Link
      to={`/events/${event.id}`}
      className={`event-compact-row${cancelled ? ' event-compact-row-cancelled' : ''}`}
    >
      {main}
    </Link>
  )
}

export function EventCompactRow(props: EventCompactRowProps) {
  return <EventCompactRowInner {...props} />
}
