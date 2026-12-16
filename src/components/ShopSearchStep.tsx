import { useEffect, useRef, useState } from 'react'
import {
  autocompletePlaces,
  createSessionToken,
  type PlaceSuggestion,
} from '../lib/googlePlaces'
import { LiveAlert, LiveStatus } from './LiveMessage'

type ShopSearchStepProps = {
  initialQuery?: string
  onSelect: (suggestion: PlaceSuggestion) => void
  onManualFallback: () => void
}

export function ShopSearchStep({
  initialQuery = '',
  onSelect,
  onManualFallback,
}: ShopSearchStepProps) {
  const [query, setQuery] = useState(initialQuery)
  const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const sessionTokenRef = useRef(createSessionToken())
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!query.trim()) {
      setSuggestions([])
      setOpen(false)
      return
    }

    const timer = window.setTimeout(async () => {
      setLoading(true)
      setError(null)

      try {
        const results = await autocompletePlaces(query, sessionTokenRef.current)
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
  }, [query])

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

  function handleSelect(suggestion: PlaceSuggestion) {
    setQuery(suggestion.fullText)
    setOpen(false)
    sessionTokenRef.current = createSessionToken()
    onSelect(suggestion)
  }

  return (
    <div className="shop-search-step">
      <label className="field">
        <span>Search for a shop</span>
        <div className="autocomplete" ref={containerRef}>
          <input
            type="search"
            value={query}
            placeholder="Start typing a shop name or address…"
            autoComplete="off"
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

      <LiveStatus message={loading ? 'Searching…' : null} />
      <LiveAlert message={error} />

      <button type="button" className="text-button" onClick={onManualFallback}>
        Can&apos;t find your shop? Add it manually
      </button>
    </div>
  )
}
