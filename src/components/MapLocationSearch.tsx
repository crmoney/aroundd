import { useEffect, useRef, useState } from 'react'
import {
  autocompleteLocations,
  createSessionToken,
  fetchLocationCoordinates,
  type PlaceSuggestion,
} from '../lib/googlePlaces'
import { LiveAlert } from './LiveMessage'

export const RADIUS_OPTIONS = [5, 10, 25, 50] as const
export type RadiusMiles = (typeof RADIUS_OPTIONS)[number]

type MapLocationSearchProps = {
  radiusMiles: RadiusMiles
  onRadiusChange: (radiusMiles: RadiusMiles) => void
  activeLocationLabel: string | null
  onLocationResolved: (location: {
    label: string
    shortName?: string
    lat: number
    lng: number
  }) => void
  onClear: () => void
}

export function MapLocationSearch({
  radiusMiles,
  onRadiusChange,
  activeLocationLabel,
  onLocationResolved,
  onClear,
}: MapLocationSearchProps) {
  const [query, setQuery] = useState('')
  const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([])
  const [loading, setLoading] = useState(false)
  const [resolving, setResolving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const sessionTokenRef = useRef(createSessionToken())
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (activeLocationLabel) {
      setQuery(activeLocationLabel)
    }
  }, [activeLocationLabel])

  useEffect(() => {
    if (!query.trim()) {
      setSuggestions([])
      setOpen(false)
      return
    }

    if (activeLocationLabel && query === activeLocationLabel) {
      setSuggestions([])
      setOpen(false)
      return
    }

    const timer = window.setTimeout(async () => {
      setLoading(true)
      setError(null)

      try {
        const results = await autocompleteLocations(query, sessionTokenRef.current)
        setSuggestions(results)
        setOpen(results.length > 0)
      } catch (err) {
        setSuggestions([])
        setOpen(false)
        setError(err instanceof Error ? err.message : 'Search failed')
      } finally {
        setLoading(false)
      }
    }, 300)

    return () => window.clearTimeout(timer)
  }, [query, activeLocationLabel])

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false)
      }
    }

    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  async function handleSelect(suggestion: PlaceSuggestion) {
    setQuery(suggestion.fullText)
    setOpen(false)
    setError(null)
    setResolving(true)

    try {
      const coords = await fetchLocationCoordinates(
        suggestion.placeId,
        suggestion.fullText,
        sessionTokenRef.current,
      )
      sessionTokenRef.current = createSessionToken()
      onLocationResolved({
        label: coords.label,
        shortName: suggestion.primaryText,
        lat: coords.lat,
        lng: coords.lng,
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not resolve location')
    } finally {
      setResolving(false)
    }
  }

  function handleClear() {
    setQuery('')
    setSuggestions([])
    setOpen(false)
    setError(null)
    sessionTokenRef.current = createSessionToken()
    onClear()
  }

  return (
    <div className="map-location-search">
      <div className="map-location-search-row">
        <label className="field map-location-search-field">
          <span>Near a location</span>
          <div className="autocomplete map-location-autocomplete" ref={containerRef}>
            <input
              type="search"
              value={query}
              placeholder="City, neighborhood, or address"
              aria-label="Near a location"
              autoComplete="off"
              disabled={resolving}
              onChange={(event) => setQuery(event.target.value)}
              onFocus={() => {
                if (suggestions.length > 0) setOpen(true)
              }}
            />
            {open ? (
              <ul className="autocomplete-list" role="listbox">
                {suggestions.map((suggestion) => (
                  <li key={suggestion.placeId}>
                    <button
                      type="button"
                      className="autocomplete-item"
                      onClick={() => handleSelect(suggestion)}
                    >
                      <strong>{suggestion.primaryText}</strong>
                      {suggestion.secondaryText ? (
                        <span>{suggestion.secondaryText}</span>
                      ) : null}
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        </label>

        <label className="field map-location-radius">
          <select
            value={radiusMiles}
            aria-label="Search radius in miles"
            disabled={resolving}
            onChange={(event) =>
              onRadiusChange(Number(event.target.value) as RadiusMiles)
            }
          >
            {RADIUS_OPTIONS.map((option) => (
              <option key={option} value={option}>
                {option} mi
              </option>
            ))}
          </select>
        </label>

        {activeLocationLabel ? (
          <button
            type="button"
            className="map-location-clear"
            aria-label="Clear location search"
            onClick={handleClear}
          >
            ×
          </button>
        ) : null}
      </div>

      {loading || resolving ? (
        <p className="form-help map-location-status">
          {resolving ? 'Finding location…' : 'Searching locations…'}
        </p>
      ) : null}
      <LiveAlert message={error} />
    </div>
  )
}
