import { Helmet } from 'react-helmet-async'
import { isEventPast } from '../lib/eventDateTime'
import { absoluteUrl } from '../lib/site'
import type { ShopEventWithShop } from '../lib/eventTypes'

type EventStructuredDataProps = {
  event: ShopEventWithShop
}

export function EventStructuredData({ event }: EventStructuredDataProps) {
  const past = isEventPast(event.starts_at, event.ends_at)
  if (past || event.status === 'cancelled') return null

  const location = {
    '@type': 'Place',
    name: event.shop.name,
    address: {
      '@type': 'PostalAddress',
      streetAddress: event.shop.address,
      addressLocality: event.shop.city ?? undefined,
      addressRegion: event.shop.state ?? undefined,
      addressCountry: 'US',
    },
  }

  const performers = event.people.map((name) => ({
    '@type': 'Person',
    name,
  }))

  const offers = event.is_free
    ? {
        '@type': 'Offer',
        price: 0,
        priceCurrency: 'USD',
        url: event.event_url ?? undefined,
        availability: 'https://schema.org/InStock',
      }
    : event.event_url
      ? {
          '@type': 'Offer',
          url: event.event_url,
          availability: 'https://schema.org/InStock',
        }
      : undefined

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Event',
    name: event.title,
    startDate: event.starts_at,
    endDate: event.ends_at ?? event.starts_at,
    eventStatus: 'https://schema.org/EventScheduled',
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    location,
    organizer: {
      '@type': 'Organization',
      name: event.shop.name,
    },
    performer: performers.length > 0 ? performers : undefined,
    offers,
    description: event.description ?? undefined,
    url: absoluteUrl(`/events/${event.id}`),
  }

  return (
    <Helmet>
      <script type="application/ld+json">{JSON.stringify(jsonLd)}</script>
    </Helmet>
  )
}
