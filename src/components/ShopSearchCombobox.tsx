import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  getShopSearchSuggestions,
  type ShopListingQueryFilters,
  type ShopSearchSuggestions,
} from '../lib/shops'
import { LiveStatus } from './LiveMessage'

type ShopSearchComboboxProps = {
  value: string
  filters: ShopListingQueryFilters
  onValueChange: (value: string) => void
  onSpecialtySelect: (specialty: string) => void
  onCitySelect: (city: string) => void
}

type FlatSuggestion =
  | { kind: 'specialty'; id: string; label: string; meta: string }
  | { kind: 'city'; id: string; label: string; meta: string }
  | { kind: 'shop'; id: string; label: string; meta: string; shopId: string }

function flattenSuggestions(suggestions: ShopSearchSuggestions): FlatSuggestion[] {
  const items: FlatSuggestion[] = []

  for (const specialty of suggestions.specialties) {
    items.push({
      kind: 'specialty',
      id: `specialty-${specialty.name}`,
      label: specialty.name,
      meta: `${specialty.count} shop${specialty.count === 1 ? '' : 's'}`,
    })
  }

  for (const city of suggestions.cities) {
    items.push({
      kind: 'city',
      id: `city-${city.name}`,
      label: city.name,
      meta: `${city.count} shop${city.count === 1 ? '' : 's'}`,
    })
  }

  for (const shop of suggestions.shops) {
    const location = [shop.city, shop.state].filter(Boolean).join(', ')
    items.push({
      kind: 'shop',
      id: `shop-${shop.id}`,
      label: shop.name,
      meta: location,
      shopId: shop.id,
    })
  }

  return items
}

function groupLabelForSuggestion(item: FlatSuggestion): string | null {
  if (item.kind === 'specialty') return 'Specialties'
  if (item.kind === 'city') return 'Cities'
  return 'Shops'
}

export function ShopSearchCombobox({
  value,
  filters,
  onValueChange,
  onSpecialtySelect,
  onCitySelect,
}: ShopSearchComboboxProps) {
  const navigate = useNavigate()
  const listboxId = useId()
  const inputId = useId()
  const [suggestions, setSuggestions] = useState<ShopSearchSuggestions>({
    specialties: [],
    cities: [],
    shops: [],
  })
  const [loading, setLoading] = useState(false)
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)
  const containerRef = useRef<HTMLDivElement>(null)
  const flatSuggestions = useMemo(() => flattenSuggestions(suggestions), [suggestions])

  useEffect(() => {
    const term = value.trim()
    if (term.length < 2) {
      setSuggestions({ specialties: [], cities: [], shops: [] })
      setOpen(false)
      setActiveIndex(-1)
      return
    }

    let cancelled = false
    const timer = window.setTimeout(async () => {
      setLoading(true)

      try {
        const nextSuggestions = await getShopSearchSuggestions(term, filters)
        if (!cancelled) {
          setSuggestions(nextSuggestions)
          const hasResults =
            nextSuggestions.specialties.length > 0 ||
            nextSuggestions.cities.length > 0 ||
            nextSuggestions.shops.length > 0
          setOpen(hasResults)
          setActiveIndex(hasResults ? 0 : -1)
        }
      } catch (err) {
        console.error('Shop search suggestions failed:', err)
        if (!cancelled) {
          setSuggestions({ specialties: [], cities: [], shops: [] })
          setOpen(false)
          setActiveIndex(-1)
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }, 300)

    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [value, filters])

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false)
        setActiveIndex(-1)
      }
    }

    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  function selectSuggestion(item: FlatSuggestion) {
    setOpen(false)
    setActiveIndex(-1)

    if (item.kind === 'specialty') {
      onSpecialtySelect(item.label)
      onValueChange('')
      return
    }

    if (item.kind === 'city') {
      onCitySelect(item.label)
      onValueChange('')
      return
    }

    navigate(`/shops/${item.shopId}`)
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (!open || flatSuggestions.length === 0) {
      if (event.key === 'Escape') {
        setOpen(false)
      }
      return
    }

    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActiveIndex((current) => (current + 1) % flatSuggestions.length)
      return
    }

    if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveIndex((current) =>
        current <= 0 ? flatSuggestions.length - 1 : current - 1,
      )
      return
    }

    if (event.key === 'Enter') {
      event.preventDefault()
      const item = flatSuggestions[activeIndex]
      if (item) selectSuggestion(item)
      return
    }

    if (event.key === 'Escape') {
      event.preventDefault()
      setOpen(false)
      setActiveIndex(-1)
    }
  }

  let lastGroup: string | null = null

  return (
    <label className="field shop-filter shop-filter-search">
      <span id={`${inputId}-label`}>Shop or city</span>
      <div className="autocomplete shop-search-combobox" ref={containerRef}>
        <input
          id={inputId}
          type="search"
          role="combobox"
          aria-expanded={open}
          aria-controls={listboxId}
          aria-labelledby={`${inputId}-label`}
          aria-autocomplete="list"
          aria-activedescendant={
            open && activeIndex >= 0 ? `${listboxId}-option-${activeIndex}` : undefined
          }
          value={value}
          placeholder="e.g. Counterpoint, or Savannah"
          autoComplete="off"
          onChange={(event) => onValueChange(event.target.value)}
          onFocus={() => {
            if (flatSuggestions.length > 0) setOpen(true)
          }}
          onKeyDown={handleKeyDown}
        />
        {loading ? <LiveStatus as="span" className="form-help" message="Searching…" /> : null}
        {open ? (
          <ul className="autocomplete-list shop-search-suggestions" id={listboxId} role="listbox">
            {flatSuggestions.map((item, index) => {
              const group = groupLabelForSuggestion(item)
              const showGroupHeading = group !== lastGroup
              lastGroup = group

              return (
                <li key={item.id} role="presentation">
                  {showGroupHeading ? (
                    <div className="shop-search-suggestion-group" role="presentation">
                      {group}
                    </div>
                  ) : null}
                  <button
                    id={`${listboxId}-option-${index}`}
                    type="button"
                    role="option"
                    aria-selected={index === activeIndex}
                    className={
                      index === activeIndex
                        ? 'autocomplete-item shop-search-suggestion-item shop-search-suggestion-item-active'
                        : 'autocomplete-item shop-search-suggestion-item'
                    }
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => selectSuggestion(item)}
                  >
                    <strong>{item.label}</strong>
                    {item.meta ? <span>{item.meta}</span> : null}
                  </button>
                </li>
              )
            })}
          </ul>
        ) : null}
      </div>
    </label>
  )
}
