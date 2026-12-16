import { useCallback, useEffect, useMemo, useRef, useState, type ComponentProps } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { PageMeta } from '../components/PageMeta'
import { ShopFilterChips } from '../components/ShopFilterChips'
import { ShopSearchCombobox } from '../components/ShopSearchCombobox'
import { ShopsMap } from '../components/ShopsMap'
import { useShopsResults } from '../hooks/useShopsResults'
import { trackSearchPerformed } from '../lib/analytics'
import { computeMapCenter, getLocationShortName } from '../lib/shopMapUtils'
import {
  buildActiveFilterChips,
  filterHighlightClass,
  type ShopFilterHighlightKey,
} from '../lib/shopsActiveFilters'
import { buildAreaEmptyMessage, buildShopsResultsLabel } from '../lib/shopsResultsLabel'
import { getShopSpecialtyOptions, type ShopListing } from '../lib/shops'
import { ShopMetaBadges } from '../components/ShopMetaBadges'
import { INVENTORY_OPTIONS, SHOP_TYPE_OPTIONS, type InventoryFilter, type ShopType } from '../types/database'
import { LiveAlert, LiveStatus } from '../components/LiveMessage'

const ALL = 'all'
const VIEW_MODE_STORAGE_KEY = 'shops-view-mode'
const LIST_PAGE_SIZE = 20
const SPARSE_RESULTS_THRESHOLD = 3
const FILTER_HIGHLIGHT_MS = 1500

function buildAddShopHref(searchFilter: string, locationLabel: string | null): string {
  const term = searchFilter.trim() || locationLabel?.trim()
  return term ? `/shops/add?q=${encodeURIComponent(term)}` : '/shops/add'
}

function ShopsZeroResults({ addShopHref }: { addShopHref: string }) {
  return (
    <div className="shops-results-empty">
      <p className="shops-results-empty-message">
        No shops here yet — be the first to add one!
      </p>
      <Link to={addShopHref} className="button">
        Add a shop
      </Link>
    </div>
  )
}

function ShopsFilteredEmpty({
  addShopHref,
  onClearFilters,
}: {
  addShopHref: string
  onClearFilters: () => void
}) {
  return (
    <div className="shops-results-empty">
      <p className="shops-results-empty-message">
        No shops matching those filters yet — be the first to add one!
      </p>
      <div className="shops-results-empty-actions">
        <button type="button" className="button" onClick={onClearFilters}>
          Clear filters
        </button>
        <Link to={addShopHref} className="button button-secondary">
          Add a shop
        </Link>
      </div>
    </div>
  )
}

function ShopsAreaEmpty({
  message,
  addShopHref,
  onSearchEverywhere,
}: {
  message: string
  addShopHref: string
  onSearchEverywhere: () => void
}) {
  return (
    <div className="shops-results-empty">
      <p className="shops-results-empty-message">{message}</p>
      <div className="shops-results-empty-actions">
        <button type="button" className="button" onClick={onSearchEverywhere}>
          Search everywhere
        </button>
        <Link to={addShopHref} className="button button-secondary">
          Add a shop
        </Link>
      </div>
    </div>
  )
}

function ShopsSparsePrompt({ addShopHref }: { addShopHref: string }) {
  return (
    <p className="shops-results-sparse-prompt">
      Know of more bookstores or record shops in this area?{' '}
      <Link to={addShopHref}>Help other Attycans find them.</Link>
    </p>
  )
}

type ViewMode = 'list' | 'map'

function readStoredViewMode(): ViewMode {
  try {
    const stored = sessionStorage.getItem(VIEW_MODE_STORAGE_KEY)
    if (stored === 'list' || stored === 'map') return stored
  } catch {
    // sessionStorage may be unavailable in some contexts
  }
  return 'map'
}

function storeViewMode(mode: ViewMode): void {
  try {
    sessionStorage.setItem(VIEW_MODE_STORAGE_KEY, mode)
  } catch {
    // ignore write failures
  }
}

function formatLocation(shop: ShopListing): string {
  const location = [shop.city, shop.state].filter(Boolean).join(', ')
  return location || 'Location unknown'
}

type ShopsResultsSummaryProps = {
  label: ReturnType<typeof buildShopsResultsLabel>
  loading: boolean
  onSearchEverywhere: () => void
}

function ShopsResultsSummary({
  label,
  loading,
  onSearchEverywhere,
}: ShopsResultsSummaryProps) {
  if (loading) {
    return <LiveStatus className="shops-results-summary" message="Updating shops…" />
  }

  return (
    <p className="shops-results-summary">
      <span>{label.primary}</span>
      {label.showSearchEverywhere ? (
        <>
          {' '}
          <span aria-hidden="true">·</span>{' '}
          <button type="button" className="text-button" onClick={onSearchEverywhere}>
            Search everywhere
          </button>
        </>
      ) : null}
    </p>
  )
}

type ShopsPageContentProps = {
  shopTypeFilter: string
  inventoryFilter: string
  specialtyFilter: string
  cityFilter: string
  specialtyOptions: string[]
  searchFilter: string
  highlightedFilter: ShopFilterHighlightKey | null
  viewMode: ViewMode
  displayShops: ShopListing[]
  globalShopCount: number
  resultsLoading: boolean
  resultsError: string | null
  resultsLabel: ReturnType<typeof buildShopsResultsLabel>
  areaEmptyMessage: string
  fallbackCenter: google.maps.LatLngLiteral
  controlledResults: NonNullable<ComponentProps<typeof ShopsMap>['controlledResults']>
  shopListingFilters: ComponentProps<typeof ShopSearchCombobox>['filters']
  activeFilterChips: ReturnType<typeof buildActiveFilterChips>
  onShopTypeFilterChange: (value: string) => void
  onInventoryFilterChange: (value: string) => void
  onSpecialtyFilterChange: (value: string) => void
  onSearchFilterChange: (value: string) => void
  onSpecialtySuggestionSelect: (specialty: string) => void
  onCitySuggestionSelect: (city: string) => void
  onRemoveFilterChip: (chipId: string) => void
  onClearAllFilters: () => void
  onSearchEverywhere: () => void
  onViewModeChange: (mode: ViewMode) => void
}

function ShopsPageContent({
  shopTypeFilter,
  inventoryFilter,
  specialtyFilter,
  cityFilter,
  specialtyOptions,
  searchFilter,
  highlightedFilter,
  viewMode,
  displayShops,
  globalShopCount,
  resultsLoading,
  resultsError,
  resultsLabel,
  areaEmptyMessage,
  fallbackCenter,
  controlledResults,
  shopListingFilters,
  activeFilterChips,
  onShopTypeFilterChange,
  onInventoryFilterChange,
  onSpecialtyFilterChange,
  onSearchFilterChange,
  onSpecialtySuggestionSelect,
  onCitySuggestionSelect,
  onRemoveFilterChip,
  onClearAllFilters,
  onSearchEverywhere,
  onViewModeChange,
}: ShopsPageContentProps) {
  const [visibleCount, setVisibleCount] = useState(LIST_PAGE_SIZE)

  useEffect(() => {
    setVisibleCount(LIST_PAGE_SIZE)
  }, [displayShops, shopTypeFilter, inventoryFilter, specialtyFilter, cityFilter, searchFilter])

  const visibleShops = displayShops.slice(0, visibleCount)
  const hasMoreShops = visibleCount < displayShops.length
  const showViewToggle = !resultsError
  const addShopHref = buildAddShopHref(
    searchFilter,
    controlledResults.locationSearch?.label ?? null,
  )

  const filtersActive = activeFilterChips.length > 0
  const showAreaEmpty =
    !resultsError &&
    !resultsLoading &&
    globalShopCount > 0 &&
    displayShops.length === 0
  const showFilteredEmpty =
    !resultsError && !resultsLoading && globalShopCount === 0 && filtersActive
  const showGlobalEmpty =
    !resultsError && !resultsLoading && globalShopCount === 0 && !filtersActive
  const showSparsePrompt =
    !resultsError &&
    !resultsLoading &&
    displayShops.length > 0 &&
    displayShops.length < SPARSE_RESULTS_THRESHOLD

  return (
    <>
      <div className="shop-filters">
        <ShopSearchCombobox
          value={searchFilter}
          filters={shopListingFilters}
          onValueChange={onSearchFilterChange}
          onSpecialtySelect={onSpecialtySuggestionSelect}
          onCitySelect={onCitySuggestionSelect}
        />

        <label
          className={`field shop-filter shop-filter-type${filterHighlightClass('shopType', highlightedFilter)}`}
        >
          <span>Shop type</span>
          <select
            value={shopTypeFilter}
            onChange={(event) => onShopTypeFilterChange(event.target.value)}
          >
            <option value={ALL}>All</option>
            {SHOP_TYPE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>

        <label
          className={`field shop-filter shop-filter-inventory${filterHighlightClass('inventory', highlightedFilter)}`}
        >
          <span>New / Used</span>
          <select
            value={inventoryFilter}
            onChange={(event) => onInventoryFilterChange(event.target.value)}
          >
            <option value={ALL}>All</option>
            {INVENTORY_OPTIONS.filter((option) => option.value !== 'new_used').map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>

        <label
          className={`field shop-filter shop-filter-specialty${filterHighlightClass('specialty', highlightedFilter)}`}
        >
          <span>Specialty</span>
          <select
            value={specialtyFilter}
            onChange={(event) => onSpecialtyFilterChange(event.target.value)}
          >
            <option value={ALL}>All</option>
            {specialtyOptions.map((specialty) => (
              <option key={specialty} value={specialty}>
                {specialty}
              </option>
            ))}
          </select>
        </label>
      </div>

      <ShopFilterChips
        chips={activeFilterChips}
        onRemove={onRemoveFilterChip}
        onClearAll={onClearAllFilters}
      />

      <LiveAlert message={resultsError} />

      {showViewToggle ? (
        <div className="view-toggle" role="tablist" aria-label="Shop listing view">
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'map'}
            className={
              viewMode === 'map' ? 'view-toggle-btn view-toggle-btn-active' : 'view-toggle-btn'
            }
            onClick={() => onViewModeChange('map')}
          >
            Map
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'list'}
            className={
              viewMode === 'list' ? 'view-toggle-btn view-toggle-btn-active' : 'view-toggle-btn'
            }
            onClick={() => onViewModeChange('list')}
          >
            List
          </button>
        </div>
      ) : null}

      {!resultsError ? (
        <ShopsResultsSummary
          label={resultsLabel}
          loading={resultsLoading}
          onSearchEverywhere={onSearchEverywhere}
        />
      ) : null}

      {showFilteredEmpty ? (
        <ShopsFilteredEmpty addShopHref={addShopHref} onClearFilters={onClearAllFilters} />
      ) : null}
      {showGlobalEmpty ? <ShopsZeroResults addShopHref={addShopHref} /> : null}
      {showAreaEmpty ? (
        <ShopsAreaEmpty
          message={areaEmptyMessage}
          addShopHref={addShopHref}
          onSearchEverywhere={onSearchEverywhere}
        />
      ) : null}

      {viewMode === 'map' && !showGlobalEmpty && !showFilteredEmpty && !showAreaEmpty ? (
        <ShopsMap
          fallbackCenter={fallbackCenter}
          controlledResults={controlledResults}
          suppressEmptyOverlay
        />
      ) : null}

      {showViewToggle && viewMode === 'list' && displayShops.length > 0 ? (
        <>
          <ul className="shop-card-list">
            {visibleShops.map((shop) => (
              <li key={shop.id}>
                <Link to={`/shops/${shop.id}`} className="shop-card">
                  <div className="shop-card-main">
                    <h2>{shop.name}</h2>
                    <p className="shop-card-location">{formatLocation(shop)}</p>
                    <ShopMetaBadges
                      shopType={shop.shop_type}
                      inventory={shop.inventory}
                      className="shop-card-badges"
                    />
                  </div>
                  <div className="shop-card-score">
                    {shop.overallScore != null ? (
                      <>
                        <strong>{shop.overallScore.toFixed(1)}</strong>
                        <span>/ 5</span>
                      </>
                    ) : (
                      <span className="shop-card-no-score">No reviews yet</span>
                    )}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
          {hasMoreShops ? (
            <div className="shops-list-load-more">
              <button
                type="button"
                className="button button-secondary"
                onClick={() => setVisibleCount((count) => count + LIST_PAGE_SIZE)}
              >
                Load more
              </button>
            </div>
          ) : null}
          {showSparsePrompt ? <ShopsSparsePrompt addShopHref={addShopHref} /> : null}
        </>
      ) : null}

      {viewMode === 'map' && showSparsePrompt ? (
        <ShopsSparsePrompt addShopHref={addShopHref} />
      ) : null}
    </>
  )
}

export function ShopsPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [shopTypeFilter, setShopTypeFilter] = useState<string>(ALL)
  const [inventoryFilter, setInventoryFilter] = useState<string>(ALL)
  const [specialtyFilter, setSpecialtyFilter] = useState<string>(ALL)
  const [cityFilter, setCityFilter] = useState('')
  const [specialtyOptions, setSpecialtyOptions] = useState<string[]>([])
  const [searchFilter, setSearchFilter] = useState(() => searchParams.get('q') ?? '')
  const [viewMode, setViewMode] = useState<ViewMode>(() => readStoredViewMode())
  const [passwordUpdatedMessage, setPasswordUpdatedMessage] = useState(false)
  const [highlightedFilter, setHighlightedFilter] = useState<ShopFilterHighlightKey | null>(null)
  const pendingLocationSearchTrack = useRef(false)
  const pendingTextSearchTrack = useRef(false)

  useEffect(() => {
    if (searchParams.get('passwordUpdated') === '1') {
      setPasswordUpdatedMessage(true)
      setSearchParams(
        (current) => {
          const next = new URLSearchParams(current)
          next.delete('passwordUpdated')
          return next
        },
        { replace: true },
      )
    }
  }, [searchParams, setSearchParams])

  useEffect(() => {
    let cancelled = false

    getShopSpecialtyOptions()
      .then((options) => {
        if (!cancelled) setSpecialtyOptions(options)
      })
      .catch(() => {
        if (!cancelled) setSpecialtyOptions([])
      })

    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!highlightedFilter) return

    const timer = window.setTimeout(() => {
      setHighlightedFilter(null)
    }, FILTER_HIGHLIGHT_MS)

    return () => window.clearTimeout(timer)
  }, [highlightedFilter])

  const shopListingFilters = useMemo(
    () => ({
      city: cityFilter || undefined,
      shopType: shopTypeFilter === ALL ? undefined : (shopTypeFilter as ShopType),
      inventory: inventoryFilter === ALL ? undefined : (inventoryFilter as InventoryFilter),
      specialty: specialtyFilter === ALL ? undefined : specialtyFilter,
    }),
    [cityFilter, shopTypeFilter, inventoryFilter, specialtyFilter],
  )

  const {
    displayShops,
    globalShops,
    loading: resultsLoading,
    error: resultsError,
    scope,
    locationSearch,
    radiusMiles,
    searchEverywhere,
    enterMapArea,
    updateMapAreaBounds,
    resolveLocationSearch,
    clearLocationSearch,
    handleRadiusChange,
  } = useShopsResults({
    shopTypeFilter,
    inventoryFilter,
    specialtyFilter,
    cityFilter,
    searchText: searchFilter,
  })

  const activeFilterChips = useMemo(
    () =>
      buildActiveFilterChips({
        searchFilter,
        shopTypeFilter,
        inventoryFilter,
        specialtyFilter,
        cityFilter,
        locationSearch,
      }),
    [
      searchFilter,
      shopTypeFilter,
      inventoryFilter,
      specialtyFilter,
      cityFilter,
      locationSearch,
    ],
  )

  const trackLocationSearch = useCallback((location: {
    label: string
    shortName?: string
    lat: number
    lng: number
  }) => {
    pendingLocationSearchTrack.current = true
    resolveLocationSearch(location)
  }, [resolveLocationSearch])

  useEffect(() => {
    if (!pendingLocationSearchTrack.current || resultsLoading || !locationSearch) {
      return
    }

    pendingLocationSearchTrack.current = false
    trackSearchPerformed({
      search_type: 'location',
      has_results: displayShops.length > 0,
    })
  }, [resultsLoading, locationSearch, displayShops.length])

  useEffect(() => {
    setSearchFilter(searchParams.get('q') ?? '')
  }, [searchParams])

  useEffect(() => {
    const term = searchFilter.trim()
    if (!term) return

    pendingTextSearchTrack.current = true
  }, [searchFilter])

  useEffect(() => {
    if (!pendingTextSearchTrack.current || resultsLoading) {
      return
    }

    pendingTextSearchTrack.current = false
    trackSearchPerformed({
      search_type: 'text',
      has_results: globalShops.length > 0,
    })
  }, [resultsLoading, globalShops.length])

  function clearSearchParam() {
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current)
        next.delete('q')
        return next
      },
      { replace: true },
    )
  }

  function handleSearchFilterChange(value: string) {
    setSearchFilter(value)
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current)
        const trimmed = value.trim()
        if (trimmed) next.set('q', trimmed)
        else next.delete('q')
        return next
      },
      { replace: true },
    )
  }

  function pulseFilterHighlight(filterKey: ShopFilterHighlightKey) {
    setHighlightedFilter(filterKey)
  }

  function handleSpecialtySuggestionSelect(specialty: string) {
    setSpecialtyFilter(specialty)
    setSearchFilter('')
    clearSearchParam()
    pulseFilterHighlight('specialty')
  }

  function handleCitySuggestionSelect(city: string) {
    setCityFilter(city)
    setSearchFilter('')
    clearSearchParam()
  }

  function handleClearAllFilters() {
    setShopTypeFilter(ALL)
    setInventoryFilter(ALL)
    setSpecialtyFilter(ALL)
    setCityFilter('')
    setSearchFilter('')
    clearSearchParam()
    searchEverywhere()
  }

  function handleRemoveFilterChip(chipId: string) {
    switch (chipId) {
      case 'search':
        handleSearchFilterChange('')
        break
      case 'shopType':
        setShopTypeFilter(ALL)
        break
      case 'inventory':
        setInventoryFilter(ALL)
        break
      case 'specialty':
        setSpecialtyFilter(ALL)
        break
      case 'city':
        setCityFilter('')
        break
      case 'location':
        searchEverywhere()
        break
      default:
        break
    }
  }

  function handleViewModeChange(mode: ViewMode) {
    setViewMode(mode)
    storeViewMode(mode)
  }

  const fallbackCenter = useMemo(() => computeMapCenter(displayShops), [displayShops])

  const resultsLabel = useMemo(
    () =>
      buildShopsResultsLabel({
        displayCount: displayShops.length,
        globalCount: globalShops.length,
        scope,
        specialtyFilter: specialtyFilter === ALL ? undefined : specialtyFilter,
        cityFilter: cityFilter || undefined,
        locationSearch,
      }),
    [displayShops.length, globalShops.length, scope, specialtyFilter, cityFilter, locationSearch],
  )

  const areaEmptyMessage = useMemo(
    () =>
      buildAreaEmptyMessage({
        specialtyFilter: specialtyFilter === ALL ? undefined : specialtyFilter,
        placeName:
          scope === 'location' && locationSearch
            ? getLocationShortName(locationSearch)
            : undefined,
      }),
    [scope, specialtyFilter, locationSearch],
  )

  const controlledResults = useMemo(
    () => ({
      shops: displayShops,
      shopsLoading: resultsLoading,
      shopsError: resultsError,
      locationSearch,
      radiusMiles,
      suppressBoundsSearch: scope === 'everywhere',
      fitToShops: scope === 'everywhere' && !resultsLoading ? displayShops : null,
      onBoundsSearch: updateMapAreaBounds,
      onUserMapInteraction: enterMapArea,
      onLocationResolved: trackLocationSearch,
      onClearLocationSearch: clearLocationSearch,
      onRadiusChange: handleRadiusChange,
    }),
    [
      displayShops,
      resultsLoading,
      resultsError,
      locationSearch,
      radiusMiles,
      scope,
      updateMapAreaBounds,
      enterMapArea,
      trackLocationSearch,
      clearLocationSearch,
      handleRadiusChange,
    ],
  )

  return (
    <section className="page shops-page">
      <PageMeta
        title="Browse Independent Bookstores & Record Stores | Attyc"
        description="Find independent bookstores and record shops worth the trip. Browse community ratings, read reviews from fellow Attycans, and discover your next favorite spot."
        path="/shops"
      />
      <div className="shops-page-header">
        <div>
          <h1>Shops</h1>
          <h2>Find bookstores and record shops worth the trip.</h2>
          <p className="lead">
            Browse independent bookstores and record stores rated and reviewed by the community.
            Discover local shops, see what other Attycans think, and find your next favorite place
            to browse.
          </p>
        </div>
        <Link to="/shops/add" className="button">
          Add a shop
        </Link>
      </div>

      {passwordUpdatedMessage ? (
        <p className="form-success page-banner" role="status">
          Your password has been updated. You&apos;re signed in and ready to go.
        </p>
      ) : null}

      <ShopsPageContent
        shopTypeFilter={shopTypeFilter}
        inventoryFilter={inventoryFilter}
        specialtyFilter={specialtyFilter}
        cityFilter={cityFilter}
        specialtyOptions={specialtyOptions}
        searchFilter={searchFilter}
        highlightedFilter={highlightedFilter}
        viewMode={viewMode}
        displayShops={displayShops}
        globalShopCount={globalShops.length}
        resultsLoading={resultsLoading}
        resultsError={resultsError}
        resultsLabel={resultsLabel}
        areaEmptyMessage={areaEmptyMessage}
        fallbackCenter={fallbackCenter}
        controlledResults={controlledResults}
        shopListingFilters={shopListingFilters}
        activeFilterChips={activeFilterChips}
        onShopTypeFilterChange={setShopTypeFilter}
        onInventoryFilterChange={setInventoryFilter}
        onSpecialtyFilterChange={setSpecialtyFilter}
        onSearchFilterChange={handleSearchFilterChange}
        onSpecialtySuggestionSelect={handleSpecialtySuggestionSelect}
        onCitySuggestionSelect={handleCitySuggestionSelect}
        onRemoveFilterChip={handleRemoveFilterChip}
        onClearAllFilters={handleClearAllFilters}
        onSearchEverywhere={searchEverywhere}
        onViewModeChange={handleViewModeChange}
      />
    </section>
  )
}
