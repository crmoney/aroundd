import { MarkerClusterer, type Renderer } from '@googlemaps/markerclusterer'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  MapLocationSearch,
  type RadiusMiles,
} from './MapLocationSearch'
import { LiveAlert, LiveStatus } from './LiveMessage'
import { loadGoogleMaps } from '../lib/googleMapsLoader'
import {
  boundsKey,
  buildInfoWindowContent,
  BRAND_SHOP_MARKER_TEAL,
  CONTINENTAL_US_BOUNDS,
  createMarkerIcon,
  DEFAULT_MAP_CENTER,
  DEFAULT_MAP_ZOOM,
  fallbackMapZoom,
  getEmbeddedMapFitPaddingPx,
  filterShopsWithinRadius,
  fitMapToContinentalUs,
  fitMapToRadiusSearch,
  fitMapToShopResults,
  getMarkerColor,
  isMappableShop,
  isWithinContinentalUs,
  mapBoundsFromGoogle,
} from '../lib/shopMapUtils'
import {
  getFilteredShopListings,
  getShopListings,
  getShopListingsInBounds,
  shopMatchesSearchQuery,
  type ShopListing,
} from '../lib/shops'
import type { LocationSearch } from '../hooks/useShopsResults'
import type { ShopType } from '../types/database'

const BOUNDS_DEBOUNCE_MS = 500
const USER_LOCATION_ZOOM = 12
const ALL = 'all'

const CLUSTER_COLOR_TEAL = '#1B4F63'
const CLUSTER_COLOR_RUST = '#B85C38'

function createClusterRenderer(mapsApi: typeof google.maps): Renderer {
  return {
    render: ({ count, position }) => {
      const fill = count >= 12 ? CLUSTER_COLOR_RUST : CLUSTER_COLOR_TEAL
      const scale = count >= 12 ? 22 : 20
      return new mapsApi.Marker({
        position,
        zIndex: 1000 + count,
        icon: {
          path: mapsApi.SymbolPath.CIRCLE,
          scale,
          fillColor: fill,
          fillOpacity: 0.92,
          strokeColor: '#1D2B30',
          strokeWeight: 2,
        },
        label: {
          text: String(count),
          color: '#ffffff',
          fontSize: '11px',
          fontWeight: '700',
        },
      })
    },
  }
}

export type ShopsMapControlledResults = {
  shops: ShopListing[]
  shopsLoading: boolean
  shopsError: string | null
  locationSearch: LocationSearch | null
  radiusMiles: RadiusMiles
  suppressBoundsSearch?: boolean
  fitToShops?: ShopListing[] | null
  onBoundsSearch: (bounds: google.maps.LatLngBounds) => void
  onUserMapInteraction?: (bounds: google.maps.LatLngBounds) => void
  onLocationResolved: (location: {
    label: string
    shortName?: string
    lat: number
    lng: number
  }) => void
  onClearLocationSearch: () => void
  onRadiusChange: (radius: RadiusMiles) => void
}

type ShopsMapProps = {
  variant?: 'full' | 'preview' | 'compact'
  cityFilter?: string
  shopTypeFilter?: string
  searchQuery?: string
  fallbackCenter?: google.maps.LatLngLiteral
  controlledResults?: ShopsMapControlledResults
  suppressEmptyOverlay?: boolean
}

export function ShopsMap({
  variant = 'full',
  cityFilter = ALL,
  shopTypeFilter = ALL,
  searchQuery = '',
  fallbackCenter = DEFAULT_MAP_CENTER,
  controlledResults,
  suppressEmptyOverlay = false,
}: ShopsMapProps) {
  const isControlled = Boolean(controlledResults)
  const isEmbedded = variant === 'preview' || variant === 'compact'
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<google.maps.Map | null>(null)
  const clustererRef = useRef<MarkerClusterer | null>(null)
  const infoWindowRef = useRef<google.maps.InfoWindow | null>(null)
  const markersRef = useRef<google.maps.Marker[]>([])
  const mapsApiRef = useRef<typeof google.maps | null>(null)
  const idleListenerRef = useRef<google.maps.MapsEventListener | null>(null)
  const radiusCircleRef = useRef<google.maps.Circle | null>(null)
  const debounceRef = useRef<number | null>(null)
  const lastSearchedBoundsKey = useRef<string | null>(null)
  const initialCenterAppliedRef = useRef(false)
  const fallbackCenterRef = useRef(fallbackCenter)
  const filtersRef = useRef({ cityFilter, shopTypeFilter })
  const locationSearchRef = useRef<LocationSearch | null>(null)
  const isProgrammaticMapMoveRef = useRef(false)
  const userMapInteractionRef = useRef(false)
  const embeddedConusFitRoRef = useRef<ResizeObserver | null>(null)

  const fitEmbeddedConus = useCallback(() => {
    const map = mapRef.current
    const mapsApi = mapsApiRef.current
    if (!map || !mapsApi) return
    isProgrammaticMapMoveRef.current = true
    fitMapToContinentalUs(map, mapsApi, getEmbeddedMapFitPaddingPx())
  }, [])

  fallbackCenterRef.current = fallbackCenter

  const [sdkReady, setSdkReady] = useState(false)
  const [mapLoading, setMapLoading] = useState(true)
  const [mapError, setMapError] = useState<string | null>(null)
  const [mapShops, setMapShops] = useState<ShopListing[]>([])
  const [shopsLoading, setShopsLoading] = useState(false)
  const [shopsError, setShopsError] = useState<string | null>(null)
  const [searchAsIMove, setSearchAsIMove] = useState(true)
  const [showSearchArea, setShowSearchArea] = useState(false)
  const [locationSearch, setLocationSearch] = useState<LocationSearch | null>(null)
  const [radiusMiles, setRadiusMiles] = useState<RadiusMiles>(25)

  const searchAsIMoveRef = useRef(searchAsIMove)
  searchAsIMoveRef.current = searchAsIMove
  filtersRef.current = { cityFilter, shopTypeFilter }
  locationSearchRef.current = isControlled
    ? (controlledResults?.locationSearch ?? null)
    : locationSearch

  const activeShops = isControlled ? (controlledResults?.shops ?? []) : mapShops
  const activeShopsLoading = isControlled
    ? (controlledResults?.shopsLoading ?? false)
    : shopsLoading
  const activeShopsError = isControlled ? (controlledResults?.shopsError ?? null) : shopsError
  const activeLocationSearch = isControlled
    ? (controlledResults?.locationSearch ?? null)
    : locationSearch
  const activeRadiusMiles = isControlled
    ? (controlledResults?.radiusMiles ?? 25)
    : radiusMiles

  const getFilterParams = useCallback(() => {
    const { cityFilter: city, shopTypeFilter: shopType } = filtersRef.current
    return {
      city: city === ALL ? undefined : city,
      shopType: shopType === ALL ? undefined : (shopType as ShopType),
    }
  }, [])

  const updateRadiusCircle = useCallback((search: LocationSearch) => {
    const map = mapRef.current
    const mapsApi = mapsApiRef.current
    if (!map || !mapsApi) return

    if (!radiusCircleRef.current) {
      radiusCircleRef.current = new mapsApi.Circle({
        map,
        strokeColor: '#09637e',
        strokeOpacity: 0.85,
        strokeWeight: 2,
        fillColor: '#09637e',
        fillOpacity: 0.08,
      })
    }

    radiusCircleRef.current.setCenter({ lat: search.lat, lng: search.lng })
    radiusCircleRef.current.setRadius(search.radiusMiles * 1609.344)
    radiusCircleRef.current.setMap(map)
  }, [])

  const clearRadiusCircle = useCallback(() => {
    radiusCircleRef.current?.setMap(null)
  }, [])

  const fetchForLocationSearch = useCallback(
    async (search: LocationSearch) => {
      setShopsLoading(true)
      setShopsError(null)

      try {
        const listings = await getFilteredShopListings(getFilterParams())
        const withinRadius = filterShopsWithinRadius(
          listings,
          { lat: search.lat, lng: search.lng },
          search.radiusMiles,
        )
        setMapShops(withinRadius)

        const map = mapRef.current
        const mapsApi = mapsApiRef.current
        if (map && mapsApi) {
          updateRadiusCircle(search)
          isProgrammaticMapMoveRef.current = true
          fitMapToRadiusSearch(
            map,
            { lat: search.lat, lng: search.lng },
            search.radiusMiles,
            withinRadius,
            mapsApi,
          )
        }
      } catch (err) {
        setShopsError(err instanceof Error ? err.message : 'Failed to load shops')
        setMapShops([])
      } finally {
        setShopsLoading(false)
      }
    },
    [getFilterParams, updateRadiusCircle],
  )

  const fetchForBounds = useCallback(
    async (bounds: google.maps.LatLngBounds) => {
      if (isControlled) {
        const mapBounds = mapBoundsFromGoogle(bounds)
        lastSearchedBoundsKey.current = boundsKey(mapBounds)
        setShowSearchArea(false)
        controlledResults?.onBoundsSearch(bounds)
        return
      }

      const mapBounds = mapBoundsFromGoogle(bounds)
      const key = boundsKey(mapBounds)
      lastSearchedBoundsKey.current = key
      setShowSearchArea(false)
      setShopsLoading(true)
      setShopsError(null)

      try {
        const listings = await getShopListingsInBounds(mapBounds, getFilterParams())
        setMapShops(listings)
      } catch (err) {
        setShopsError(err instanceof Error ? err.message : 'Failed to load shops')
        setMapShops([])
      } finally {
        setShopsLoading(false)
      }
    },
    [controlledResults, getFilterParams, isControlled],
  )

  const handleBoundsChange = useCallback(
    (bounds: google.maps.LatLngBounds) => {
      if (locationSearchRef.current) return

      if (isProgrammaticMapMoveRef.current) {
        isProgrammaticMapMoveRef.current = false
        return
      }

      if (isControlled && controlledResults?.suppressBoundsSearch) {
        if (userMapInteractionRef.current) {
          userMapInteractionRef.current = false
          controlledResults.onUserMapInteraction?.(bounds)
        }
        return
      }

      const key = boundsKey(mapBoundsFromGoogle(bounds))

      if (searchAsIMoveRef.current) {
        if (key !== lastSearchedBoundsKey.current) {
          void fetchForBounds(bounds)
        }
        return
      }

      setShowSearchArea(key !== lastSearchedBoundsKey.current)
    },
    [controlledResults, fetchForBounds, isControlled],
  )

  const scheduleBoundsChange = useCallback(
    (bounds: google.maps.LatLngBounds) => {
      if (debounceRef.current) window.clearTimeout(debounceRef.current)
      debounceRef.current = window.setTimeout(() => {
        handleBoundsChange(bounds)
      }, BOUNDS_DEBOUNCE_MS)
    },
    [handleBoundsChange],
  )

  const applyInitialCenter = useCallback(
    (map: google.maps.Map) => {
      if (initialCenterAppliedRef.current) return
      initialCenterAppliedRef.current = true

      const setFallback = () => {
        const center = fallbackCenterRef.current
        map.setCenter(center)
        map.setZoom(fallbackMapZoom(center))
      }

      if (!navigator.geolocation) {
        setFallback()
        return
      }

      navigator.geolocation.getCurrentPosition(
        (position) => {
          map.setCenter({
            lat: position.coords.latitude,
            lng: position.coords.longitude,
          })
          map.setZoom(USER_LOCATION_ZOOM)
        },
        () => setFallback(),
        { enableHighAccuracy: false, timeout: 8000 },
      )
    },
    [],
  )

  useEffect(() => {
    let cancelled = false

    loadGoogleMaps()
      .then((mapsApi) => {
        if (cancelled) return

        mapsApiRef.current = mapsApi

        if (!containerRef.current || mapRef.current) {
          setSdkReady(true)
          setMapLoading(false)
          return
        }

        const map = new mapsApi.Map(containerRef.current, {
          center: isEmbedded ? DEFAULT_MAP_CENTER : fallbackCenterRef.current,
          zoom: isEmbedded ? DEFAULT_MAP_ZOOM : fallbackMapZoom(fallbackCenterRef.current),
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: false,
          ...(isEmbedded
            ? {
                minZoom: 3,
                restriction: {
                  latLngBounds: {
                    north: CONTINENTAL_US_BOUNDS.north,
                    south: CONTINENTAL_US_BOUNDS.south,
                    west: CONTINENTAL_US_BOUNDS.west,
                    east: CONTINENTAL_US_BOUNDS.east,
                  },
                  strictBounds: false,
                },
              }
            : {}),
        })

        mapRef.current = map
        infoWindowRef.current = new mapsApi.InfoWindow()
        clustererRef.current = new MarkerClusterer({
          map,
          markers: [],
          renderer: createClusterRenderer(mapsApi),
        })

        if (isEmbedded) {
          fitEmbeddedConus()

          const container = containerRef.current
          if (container && typeof ResizeObserver !== 'undefined') {
            embeddedConusFitRoRef.current?.disconnect()
            const ro = new ResizeObserver(() => fitEmbeddedConus())
            ro.observe(container)
            embeddedConusFitRoRef.current = ro
          }
        }

        if (!isEmbedded) {
          applyInitialCenter(map)
          map.addListener('dragstart', () => {
            if (!isProgrammaticMapMoveRef.current) {
              userMapInteractionRef.current = true
            }
          })
          map.addListener('zoom_changed', () => {
            if (!isProgrammaticMapMoveRef.current) {
              userMapInteractionRef.current = true
            }
          })
          idleListenerRef.current = map.addListener('idle', () => {
            const bounds = map.getBounds()
            if (bounds) scheduleBoundsChange(bounds)
          })
        }

        setSdkReady(true)
        setMapLoading(false)
      })
      .catch((err) => {
        if (!cancelled) {
          setMapError(err instanceof Error ? err.message : 'Failed to load map')
          setMapLoading(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [applyInitialCenter, fitEmbeddedConus, isEmbedded, scheduleBoundsChange])

  useEffect(() => {
    if (!sdkReady || !isEmbedded) return

    const mq = window.matchMedia('(max-width: 600px)')
    const onChange = () => fitEmbeddedConus()
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [sdkReady, isEmbedded, fitEmbeddedConus])

  useEffect(() => {
    if (!sdkReady || !isEmbedded) return

    setShopsLoading(true)
    setShopsError(null)

    getShopListings()
      .then((listings) => setMapShops(listings))
      .catch((err) => {
        setShopsError(err instanceof Error ? err.message : 'Failed to load shops')
        setMapShops([])
      })
      .finally(() => setShopsLoading(false))
  }, [sdkReady, isEmbedded])

  useEffect(() => {
    if (!sdkReady || isEmbedded || isControlled) return

    if (locationSearch) {
      void fetchForLocationSearch(locationSearch)
      return
    }

    const map = mapRef.current
    const bounds = map?.getBounds()
    if (bounds) void fetchForBounds(bounds)
  }, [
    cityFilter,
    shopTypeFilter,
    sdkReady,
    locationSearch,
    fetchForBounds,
    fetchForLocationSearch,
    isEmbedded,
    isControlled,
  ])

  useEffect(() => {
    if (!isControlled || !controlledResults?.locationSearch || isEmbedded || !sdkReady) return
    if (controlledResults.suppressBoundsSearch) return

    const search = controlledResults.locationSearch
    const map = mapRef.current
    const mapsApi = mapsApiRef.current
    if (!map || !mapsApi) return

    updateRadiusCircle(search)
    isProgrammaticMapMoveRef.current = true
    fitMapToRadiusSearch(
      map,
      { lat: search.lat, lng: search.lng },
      search.radiusMiles,
      controlledResults.shops,
      mapsApi,
    )
  }, [
    controlledResults?.locationSearch,
    controlledResults?.shops,
    controlledResults?.suppressBoundsSearch,
    isControlled,
    isEmbedded,
    sdkReady,
    updateRadiusCircle,
  ])

  useEffect(() => {
    if (!isControlled || !controlledResults?.fitToShops?.length || isEmbedded || !sdkReady) {
      return
    }

    const map = mapRef.current
    const mapsApi = mapsApiRef.current
    if (!map || !mapsApi) return

    isProgrammaticMapMoveRef.current = true
    fitMapToShopResults(map, controlledResults.fitToShops, mapsApi)
  }, [controlledResults?.fitToShops, isControlled, isEmbedded, sdkReady])

  useEffect(() => {
    const mapsApi = mapsApiRef.current
    const map = mapRef.current
    const clusterer = clustererRef.current
    const infoWindow = infoWindowRef.current
    if (!sdkReady || !mapsApi || !map || !clusterer || !infoWindow) return

    for (const marker of markersRef.current) {
      marker.setMap(null)
    }
    markersRef.current = []

    const mappableShops = activeShops
      .filter(isMappableShop)
      .filter(
        (shop) =>
          !isEmbedded ||
          isWithinContinentalUs(shop.lat!, shop.lng!),
      )
      .filter((shop) => isControlled || shopMatchesSearchQuery(shop, searchQuery))
    clusterer.clearMarkers()

    for (const shop of mappableShops) {
      const position = { lat: shop.lat!, lng: shop.lng! }

      const markerColor = isEmbedded
        ? BRAND_SHOP_MARKER_TEAL
        : getMarkerColor(shop.overallScore)
      const marker = new mapsApi.Marker({
        position,
        icon: createMarkerIcon(markerColor, mapsApi, isEmbedded ? 'compact' : 'default'),
        optimized: false,
        title: shop.name,
      })

      marker.addListener('click', () => {
        infoWindow.setContent(buildInfoWindowContent(shop))
        infoWindow.open({ map, anchor: marker })
      })

      markersRef.current.push(marker)
    }

    clusterer.addMarkers(markersRef.current)

    if (isEmbedded) {
      fitEmbeddedConus()
    }

  }, [activeShops, fitEmbeddedConus, isEmbedded, isControlled, searchQuery, sdkReady])

  useEffect(() => {
    return () => {
      if (debounceRef.current) window.clearTimeout(debounceRef.current)
      idleListenerRef.current?.remove()
      radiusCircleRef.current?.setMap(null)
      clustererRef.current?.clearMarkers()
      for (const marker of markersRef.current) {
        marker.setMap(null)
      }
      markersRef.current = []
      infoWindowRef.current?.close()
      embeddedConusFitRoRef.current?.disconnect()
      embeddedConusFitRoRef.current = null
      mapRef.current = null
      clustererRef.current = null
      infoWindowRef.current = null
      mapsApiRef.current = null
    }
  }, [])

  function handleSearchArea() {
    const bounds = mapRef.current?.getBounds()
    if (bounds) void fetchForBounds(bounds)
  }

  function handleSearchAsIMoveChange(enabled: boolean) {
    setSearchAsIMove(enabled)
    if (enabled && showSearchArea) {
      const bounds = mapRef.current?.getBounds()
      if (bounds) void fetchForBounds(bounds)
    }
  }

  function handleLocationResolved(location: { label: string; lat: number; lng: number }) {
    setShowSearchArea(false)
    if (isControlled) {
      controlledResults?.onLocationResolved(location)
      return
    }

    setLocationSearch({
      ...location,
      radiusMiles,
    })
  }

  function handleRadiusChange(nextRadius: RadiusMiles) {
    if (isControlled) {
      controlledResults?.onRadiusChange(nextRadius)
      return
    }

    setRadiusMiles(nextRadius)
    if (locationSearch) {
      setLocationSearch({ ...locationSearch, radiusMiles: nextRadius })
    }
  }

  function handleClearLocationSearch() {
    clearRadiusCircle()
    if (isControlled) {
      controlledResults?.onClearLocationSearch()
    } else {
      setLocationSearch(null)
    }
    lastSearchedBoundsKey.current = null
    setShowSearchArea(false)
  }

  const emptyMessage = isEmbedded
    ? 'No shops yet.'
    : activeLocationSearch
      ? `No shops within ${activeLocationSearch.radiusMiles} miles of this location.`
      : 'No shops in this area.'

  const showEmptyOverlay =
    !suppressEmptyOverlay &&
    !activeShopsLoading &&
    !activeShopsError &&
    activeShops.length === 0

  if (mapError) {
    return <LiveAlert message={mapError} />
  }

  const wrapperClassName = [
    'shops-map-wrapper',
    variant === 'preview' ? 'shops-map-wrapper-preview' : '',
    variant === 'compact' ? 'shops-map-wrapper-compact' : '',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div className={wrapperClassName}>
      {!isEmbedded ? (
        <>
          <MapLocationSearch
            radiusMiles={activeRadiusMiles}
            onRadiusChange={handleRadiusChange}
            activeLocationLabel={activeLocationSearch?.label ?? null}
            onLocationResolved={handleLocationResolved}
            onClear={handleClearLocationSearch}
          />

          <div className="shops-map-controls">
            <label className="shops-map-toggle">
              <input
                type="checkbox"
                checked={searchAsIMove}
                disabled={Boolean(activeLocationSearch)}
                onChange={(event) => handleSearchAsIMoveChange(event.target.checked)}
              />
              <span>Search as I move the map</span>
            </label>
            {activeLocationSearch ? (
              <span className="form-help shops-map-status">
                Showing shops within {activeLocationSearch.radiusMiles} mi
              </span>
            ) : null}
            {activeShopsLoading ? (
              <LiveStatus as="span" className="form-help shops-map-status" message="Updating shops…" />
            ) : null}
          </div>
        </>
      ) : null}

      <LiveAlert message={activeShopsError} />

      <div className="shops-map-container">
        {mapLoading ? (
          <LiveStatus className="form-help shops-map-loading" message="Loading map…" />
        ) : null}
        {isEmbedded && activeShopsLoading ? (
          <LiveStatus
            className="form-help shops-map-loading shops-map-loading-overlay"
            message="Loading shops…"
          />
        ) : null}
        {showEmptyOverlay ? <p className="shops-map-empty">{emptyMessage}</p> : null}
        {!isEmbedded && !activeLocationSearch && showSearchArea ? (
          <button
            type="button"
            className="button shops-map-search-area"
            onClick={handleSearchArea}
          >
            Search this area
          </button>
        ) : null}
        <div ref={containerRef} className="shops-map" aria-label="Shop locations map" />
      </div>
    </div>
  )
}
