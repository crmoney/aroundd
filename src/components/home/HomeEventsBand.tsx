import { Link } from 'react-router-dom'
import { EventTicketCard } from '../EventTicketCard'
import type { ShopEventWithShop } from '../../lib/eventTypes'

type HomeEventsBandProps = {
  events: ShopEventWithShop[]
  cityLabel?: string | null
  areaLabel?: string | null
}

export function HomeEventsBand({ events, cityLabel, areaLabel }: HomeEventsBandProps) {
  if (events.length < 3) return null

  const heading = areaLabel?.trim()
    ? `This week near ${areaLabel.trim()}`
    : cityLabel?.trim()
      ? `This week near ${cityLabel.trim()}`
      : 'This week at bookstores & record shops'

  return (
    <section className="home-section home-events-band" aria-labelledby="home-events-heading">
      <div className="site-container">
        <div className="home-events-band-header">
          <h2 id="home-events-heading">{heading}</h2>
          <Link to="/events" className="home-events-see-all">
            All events &rarr;
          </Link>
        </div>
        <div className="home-events-scroll">
          <ul className="home-events-list">
            {events.map((event) => (
              <li key={event.id}>
                <EventTicketCard event={event} />
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  )
}
