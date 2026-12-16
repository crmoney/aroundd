import { useCallback, useEffect, useMemo, useState } from 'react'
import type { RadiusMiles } from '../components/MapLocationSearch'
import {
  filterShopsByBounds,
  filterShopsWithinRadius,
  mapBoundsFromGoogle,
} from '../lib/shopMapUtils'
import {
  fetchShopListingsForQuery,
  type MapBounds,
  type ShopListing,
  type ShopListingQueryFilters,
} from '../lib/shops'
import type { InventoryFilter, ShopType } from '../types/database'

const ALL = 'all'

export type ResultsScope = 'everywhere' | 'map-area' | 'location'

export type LocationSearch = {
  label: string
  shortName?: string
  lat: number
  lng: number
  radiusMiles: RadiusMiles
}

type UseShopsResultsOptions = {
  shopTypeFilter: string
  inventoryFilter: string
  specialtyFilter: string
  cityFilter: string
  searchText: string
}

export function useShopsResults({
  shopTypeFilter,
  inventoryFilter,
  specialtyFilter,
  cityFilter,
  searchText,
}: UseShopsResultsOptions) {
  const [globalShops, setGlobalShops] = useState<ShopListing[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [scope, setScope] = useState<ResultsScope>('everywhere')
  const [mapBounds, setMapBounds] = useState<MapBounds | null>(null)
  const [locationSearch, setLocationSearch] = useState<LocationSearch | null>(null)
  const [radiusMiles, setRadiusMiles] = useState<RadiusMiles>(25)

  const getFilterParams = useCallback((): ShopListingQueryFilters => {
    return {
      city: cityFilter || undefined,
      shopType: shopTypeFilter === ALL ? undefined : (shopTypeFilter as ShopType),
      inventory: inventoryFilter === ALL ? undefined : (inventoryFilter as InventoryFilter),
      specialty: specialtyFilter === ALL ? undefined : specialtyFilter,
    }
  }, [cityFilter, shopTypeFilter, inventoryFilter, specialtyFilter])

  useEffect(() => {
    let cancelled = false

    async function load() {
      setLoading(true)
      setError(null)

      try {
        const listings = await fetchShopListingsForQuery(getFilterParams(), searchText)
        if (!cancelled) {
          setGlobalShops(listings)
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load shops')
          setGlobalShops([])
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    void load()

    return () => {
      cancelled = true
    }
  }, [getFilterParams, searchText])

  useEffect(() => {
    setScope('everywhere')
    setMapBounds(null)
    setLocationSearch(null)
  }, [shopTypeFilter, inventoryFilter, specialtyFilter, cityFilter, searchText])

  const displayShops = useMemo(() => {
    if (scope === 'location' && locationSearch) {
      return filterShopsWithinRadius(
        globalShops,
        { lat: locationSearch.lat, lng: locationSearch.lng },
        locationSearch.radiusMiles,
      )
    }

    if (scope === 'map-area' && mapBounds) {
      return filterShopsByBounds(globalShops, mapBounds)
    }

    return globalShops
  }, [globalShops, scope, locationSearch, mapBounds])

  const searchEverywhere = useCallback(() => {
    setScope('everywhere')
    setMapBounds(null)
    setLocationSearch(null)
  }, [])

  const enterMapArea = useCallback((bounds: google.maps.LatLngBounds) => {
    setScope('map-area')
    setMapBounds(mapBoundsFromGoogle(bounds))
    setLocationSearch(null)
  }, [])

  const updateMapAreaBounds = useCallback((bounds: google.maps.LatLngBounds) => {
    setScope('map-area')
    setMapBounds(mapBoundsFromGoogle(bounds))
  }, [])

  const clearLocationSearch = useCallback(() => {
    setLocationSearch(null)
    setScope('everywhere')
  }, [])

  const resolveLocationSearch = useCallback(
    (location: { label: string; shortName?: string; lat: number; lng: number }) => {
      setScope('location')
      setMapBounds(null)
      setLocationSearch({
        ...location,
        radiusMiles,
      })
    },
    [radiusMiles],
  )

  const handleRadiusChange = useCallback((nextRadius: RadiusMiles) => {
    setRadiusMiles(nextRadius)
    setLocationSearch((current) =>
      current ? { ...current, radiusMiles: nextRadius } : current,
    )
  }, [])

  return {
    displayShops,
    globalShops,
    loading,
    error,
    scope,
    locationSearch,
    radiusMiles,
    searchEverywhere,
    enterMapArea,
    updateMapAreaBounds,
    resolveLocationSearch,
    clearLocationSearch,
    handleRadiusChange,
  }
}
