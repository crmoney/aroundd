import { useEffect, useRef, useState } from 'react'
import { searchPlacesInTown, searchShopsForTagging, type ShopTagOption } from '../lib/shops'
import { LiveAlert, LiveStatus } from './LiveMessage'

type ShopPickerProps = {
  selectedShop: ShopTagOption | null
  onSelect: (shop: ShopTagOption | null) => void
  placeholder?: string
  townSlug?: string
}

function formatShopChipLabel(shop: ShopTagOption): string {
  const location = [shop.city, shop.state].filter(Boolean).join(', ')
  return location ? `${shop.name} · ${location}` : shop.name
}

export function ShopPicker({
  selectedShop,
  onSelect,
  placeholder = 'Search places by name or city',
  townSlug,
}: ShopPickerProps) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<ShopTagOption[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const [isSearching, setIsSearching] = useState(!selectedShop)
  const containerRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const [previousShop, setPreviousShop] = useState(selectedShop)
  if (selectedShop !== previousShop) {
    setPreviousShop(selectedShop)
    if (selectedShop) setIsSearching(false)
  }

  useEffect(() => {
    if (!isSearching || !query.trim()) return

    const timer = window.setTimeout(async () => {
      setLoading(true)
      setError(null)

      try {
        const shops = townSlug
          ? await searchPlacesInTown(townSlug, query)
          : await searchShopsForTagging(query)
        setResults(shops)
        setOpen(true)
      } catch (err) {
        console.error('Shop search failed:', err)
        setResults([])
        setOpen(false)
        setError('Place search failed')
      } finally {
        setLoading(false)
      }
    }, 300)

    return () => window.clearTimeout(timer)
  }, [query, isSearching, townSlug])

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

  function handleSelect(shop: ShopTagOption) {
    onSelect(shop)
    setQuery('')
    setIsSearching(false)
    setOpen(false)
    setResults([])
  }

  function handleChangeShop() {
    onSelect(null)
    setQuery('')
    setIsSearching(true)
    setOpen(false)
    setResults([])
    requestAnimationFrame(() => inputRef.current?.focus())
  }

  function handleInputChange(value: string) {
    setQuery(value)
    if (!value.trim()) {
      setResults([])
      setOpen(false)
      setError(null)
    }
    if (selectedShop) {
      onSelect(null)
    }
  }

  const showEmpty = isSearching && query.trim().length > 0 && !loading && results.length === 0 && !error

  return (
    <div className="shop-picker">
      {selectedShop && !isSearching ? (
        <div className="shop-picker-selected">
          <span className="shop-picker-chip">{formatShopChipLabel(selectedShop)}</span>
          <button type="button" className="text-button shop-picker-change" onClick={handleChangeShop}>
            Change
          </button>
        </div>
      ) : (
        <div className="autocomplete" ref={containerRef}>
          <input
            ref={inputRef}
            type="search"
            value={query}
            placeholder={placeholder}
            autoComplete="off"
            onChange={(event) => handleInputChange(event.target.value)}
            onFocus={() => {
              if (results.length > 0) setOpen(true)
            }}
          />
          {open && results.length > 0 ? (
            <ul className="autocomplete-list" role="listbox">
              {results.map((shop) => (
                <li key={shop.id}>
                  <button
                    type="button"
                    className="autocomplete-item"
                    onClick={() => handleSelect(shop)}
                  >
                    <strong>{shop.name}</strong>
                    {[shop.city, shop.state].filter(Boolean).length > 0 ? (
                      <span>{[shop.city, shop.state].filter(Boolean).join(', ')}</span>
                    ) : null}
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          {showEmpty ? <p className="shop-picker-empty">No matching places</p> : null}
        </div>
      )}
      <LiveStatus message={loading ? 'Searching places…' : null} />
      <LiveAlert message={error} />
    </div>
  )
}
