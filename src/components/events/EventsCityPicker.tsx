import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { countEventsNearForPicker, type EventCityCount } from '../../lib/events'
import { METRO_AREAS } from '../../lib/metroAreas'
import { sanitizeUserFilterText } from '../../lib/postgrestFilter'
import { stateDisplayName } from '../../lib/usStates'

type MetroCard = {
  slug: string
  name: string
  count: number
}

type EventsCityPickerProps = {
  cityCounts: EventCityCount[]
  keepCityLabel: string | null
  onKeepCurrent: () => void
  onNearYou: (lat: number, lng: number) => void
}

export function EventsCityPicker({
  cityCounts,
  keepCityLabel,
  onKeepCurrent,
  onNearYou,
}: EventsCityPickerProps) {
  const [search, setSearch] = useState('')
  const [metroCards, setMetroCards] = useState<MetroCard[]>([])
  const [metroLoading, setMetroLoading] = useState(true)
  const [geoLoading, setGeoLoading] = useState(false)
  const [geoDenied, setGeoDenied] = useState(false)

  useEffect(() => {
    let cancelled = false
    setMetroLoading(true)
    Promise.all(
      METRO_AREAS.map(async (area) => {
        const count = await countEventsNearForPicker(area.lat, area.lng, area.radiusMiles, 30)
        return { slug: area.slug, name: area.name, count }
      }),
    )
      .then((cards) => {
        if (cancelled) return
        setMetroCards(
          cards.filter((card) => card.count > 0).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
        )
      })
      .catch(() => {
        if (!cancelled) setMetroCards([])
      })
      .finally(() => {
        if (!cancelled) setMetroLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const searchTerm = sanitizeUserFilterText(search).toLowerCase()

  const typeaheadMatches = useMemo(() => {
    if (!searchTerm) return []
    return cityCounts
      .filter((entry) => {
        const hay = `${entry.city} ${entry.state ?? ''}`.toLowerCase()
        return hay.includes(searchTerm)
      })
      .slice(0, 12)
  }, [cityCounts, searchTerm])

  const filteredCities = useMemo(() => {
    if (!searchTerm) return cityCounts
    return cityCounts.filter((entry) => {
      const hay = `${entry.city} ${entry.state ?? ''}`.toLowerCase()
      return hay.includes(searchTerm)
    })
  }, [cityCounts, searchTerm])

  const citiesByState = useMemo(() => {
    const map = new Map<string, EventCityCount[]>()
    for (const entry of filteredCities) {
      const stateKey = entry.state?.trim().toUpperCase() || 'OTHER'
      const list = map.get(stateKey) ?? []
      list.push(entry)
      map.set(stateKey, list)
    }
    return [...map.entries()]
      .sort((a, b) => stateDisplayName(a[0]).localeCompare(stateDisplayName(b[0])))
      .map(([stateCode, cities]) => ({
        stateCode,
        stateName: stateDisplayName(stateCode === 'OTHER' ? null : stateCode),
        cities: cities.sort((a, b) => a.city.localeCompare(b.city)),
      }))
  }, [filteredCities])

  function handleUseLocation() {
    if (!navigator.geolocation) {
      setGeoDenied(true)
      return
    }
    setGeoLoading(true)
    setGeoDenied(false)
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setGeoLoading(false)
        onNearYou(position.coords.latitude, position.coords.longitude)
      },
      () => {
        setGeoLoading(false)
        setGeoDenied(true)
      },
      { enableHighAccuracy: false, timeout: 12_000, maximumAge: 0 },
    )
  }

  return (
    <div className="events-city-picker">
      {keepCityLabel ? (
        <p className="events-picker-keep">
          Currently showing: {keepCityLabel} —{' '}
          <button type="button" className="text-button" onClick={onKeepCurrent}>
            keep
          </button>
        </p>
      ) : null}

      <div className="events-picker-toolbar">
        <div className="events-picker-search-wrap">
          <label className="field events-picker-search-field">
            <span className="visually-hidden">Search cities with upcoming events</span>
            <input
              type="search"
              className="events-picker-search-input"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search city or state"
              autoComplete="off"
              role="combobox"
              aria-expanded={typeaheadMatches.length > 0}
              aria-controls="events-picker-typeahead"
            />
          </label>
          {typeaheadMatches.length > 0 ? (
            <ul id="events-picker-typeahead" className="events-picker-typeahead" role="listbox">
              {typeaheadMatches.map((entry) => (
                <li key={`${entry.slug}-${entry.state ?? ''}`} role="option">
                  <Link to={`/events/${entry.slug}`}>
                    {entry.city}
                    {entry.state ? `, ${entry.state}` : ''} · {entry.count} event
                    {entry.count === 1 ? '' : 's'}
                  </Link>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
        <button
          type="button"
          className="button button-secondary events-picker-geo-button"
          disabled={geoLoading}
          onClick={handleUseLocation}
        >
          {geoLoading ? 'Locating…' : 'Use my location'}
        </button>
      </div>

      {geoDenied ? (
        <p className="events-picker-geo-note" role="status">
          Location access was denied. Search for a city or pick an area below.
        </p>
      ) : null}

      <section className="events-picker-section" aria-labelledby="popular-areas-heading">
        <h2 id="popular-areas-heading" className="events-picker-section-heading">
          Popular areas
        </h2>
        {metroLoading ? <p className="events-picker-muted">Loading areas…</p> : null}
        {!metroLoading && metroCards.length === 0 ? (
          <p className="events-picker-muted">No upcoming events in featured areas right now.</p>
        ) : null}
        <ul className="events-metro-grid">
          {metroCards.map((card) => (
            <li key={card.slug}>
              <Link to={`/events/area/${card.slug}`} className="events-metro-card">
                <span className="events-metro-name">{card.name}</span>
                <span className="events-metro-count">
                  {card.count} event{card.count === 1 ? '' : 's'}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className="events-picker-section" aria-labelledby="all-cities-heading">
        <h2 id="all-cities-heading" className="events-picker-section-heading">
          All cities by state
        </h2>
        <div className="events-state-list">
          {citiesByState.map(({ stateCode, stateName, cities }) => (
            <details key={stateCode} className="events-state-details">
              <summary>{stateName}</summary>
              <ul className="events-state-cities">
                {cities.map((entry) => (
                  <li key={`${stateCode}-${entry.slug}`}>
                    <Link to={`/events/${entry.slug}`}>
                      {entry.city}
                      {entry.state ? `, ${entry.state}` : ''} · {entry.count}
                    </Link>
                  </li>
                ))}
              </ul>
            </details>
          ))}
        </div>
      </section>
    </div>
  )
}
