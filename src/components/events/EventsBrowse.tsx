import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { EventCompactRow } from '../EventCompactRow'
import { LiveAlert, LiveStatus } from '../LiveMessage'
import { PageMeta } from '../PageMeta'
import { EventsCityPicker } from './EventsCityPicker'
import { eventDayKey, formatEventDayHeading } from '../../lib/eventDateTime'
import {
  clearEventsPickerReturn,
  clearSavedEventsCity,
  eventCityLabelFromSlug,
  formatEventCityLabel,
  loadEventsPickerKeepLabel,
  loadEventsPickerReturn,
  loadSavedEventsCity,
  parseEventCitySlug,
  saveEventsCity,
  storeEventsPickerReturn,
  type StoredPickerReturn,
} from '../../lib/eventCity'
import { fetchVisitorGeo, NEARBY_EVENTS_RADIUS_MILES } from '../../lib/geo'
import { getMetroAreaBySlug, findMetroAreaContaining } from '../../lib/metroAreas'
import { authorSlug } from '../../lib/authorNormalize'
import {
  findEventCitiesForLegacySlug,
  getPublicEvents,
  getPublishedEventCountForCitySlug,
  getUpcomingEventCountsByCity,
  type EventCityCount,
  type PublicEventsFilters,
} from '../../lib/events'
import { SHOP_EVENT_TYPES, SHOP_EVENT_TYPE_LABELS } from '../../lib/eventTypes'
import type { ShopEventWithShop } from '../../lib/eventTypes'

const PAGE_SIZE = 30

type EventsBrowseProps = {
  citySlug?: string
  areaSlug?: string
}

type BrowseScope =
  | { type: 'picker'; keepLabel: string | null }
  | { type: 'city'; label: string; slug?: string; city?: string }
  | { type: 'area'; areaSlug: string; label: string }
  | { type: 'near'; lat: number; lng: number; label: string }
  | { type: 'person'; name: string }

function parseFilters(params: URLSearchParams, citySlug?: string, areaSlug?: string): PublicEventsFilters {
  const type = params.get('type')
  const date = params.get('date')
  return {
    citySlug,
    areaSlug,
    personName: params.get('person')?.trim() || undefined,
    type:
      type && (SHOP_EVENT_TYPES as readonly string[]).includes(type)
        ? (type as PublicEventsFilters['type'])
        : undefined,
    freeOnly: params.get('free') === '1',
    shopId: params.get('shop')?.trim() || undefined,
    dateRange:
      date === 'week' || date === 'weekend' || date === '30days' ? date : undefined,
  }
}

function scopeToFilters(scope: BrowseScope, base: PublicEventsFilters): PublicEventsFilters {
  if (scope.type === 'city') {
    return {
      ...base,
      citySlug: scope.slug,
      city: scope.slug ? undefined : scope.city,
      areaSlug: undefined,
    }
  }
  if (scope.type === 'area') {
    return { ...base, areaSlug: scope.areaSlug, citySlug: undefined, city: undefined }
  }
  if (scope.type === 'near') {
    return {
      ...base,
      areaSlug: undefined,
      citySlug: undefined,
      city: undefined,
      near: { lat: scope.lat, lng: scope.lng, radiusMiles: NEARBY_EVENTS_RADIUS_MILES },
    }
  }
  if (scope.type === 'person') {
    return { ...base, personName: scope.name }
  }
  return base
}

export function EventsBrowse({ citySlug, areaSlug }: EventsBrowseProps) {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const forcePicker = searchParams.get('pick') === '1'
  const [legacyCityChoices, setLegacyCityChoices] = useState<EventCityCount[] | null>(null)
  const [legacyResolving, setLegacyResolving] = useState(
    () => Boolean(citySlug && !parseEventCitySlug(citySlug).stateCode),
  )

  const pickerKeepRef = useRef<string | null>(null)
  const pickerReturnRef = useRef<StoredPickerReturn | null>(null)

  const [scope, setScope] = useState<BrowseScope | null>(null)
  const [events, setEvents] = useState<ShopEventWithShop[]>([])
  const [cityCounts, setCityCounts] = useState<EventCityCount[]>([])
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [hasMore, setHasMore] = useState(false)

  const baseFilters = useMemo(
    () => parseFilters(searchParams, citySlug, areaSlug),
    [searchParams, citySlug, areaSlug],
  )

  const loadEventsForScope = useCallback(
    async (activeScope: BrowseScope, offset = 0) => {
      if (activeScope.type === 'picker') {
        const counts = await getUpcomingEventCountsByCity(30)
        return { counts, rows: [] as ShopEventWithShop[], hasMore: false }
      }
      const rows = await getPublicEvents({
        ...scopeToFilters(activeScope, baseFilters),
        limit: PAGE_SIZE,
        offset,
      })
      return {
        counts: null as EventCityCount[] | null,
        rows,
        hasMore: rows.length >= PAGE_SIZE,
      }
    },
    [baseFilters],
  )

  const resolveInitialScope = useCallback(async (): Promise<BrowseScope> => {
    if (baseFilters.personName) {
      return { type: 'person', name: baseFilters.personName }
    }
    if (areaSlug) {
      const metro = getMetroAreaBySlug(areaSlug)
      return {
        type: 'area',
        areaSlug,
        label: metro?.name ?? areaSlug,
      }
    }
    if (citySlug) {
      return { type: 'city', label: eventCityLabelFromSlug(citySlug), slug: citySlug }
    }
    if (forcePicker) {
      return {
        type: 'picker',
        keepLabel: pickerKeepRef.current ?? loadEventsPickerKeepLabel(),
      }
    }

    const saved = loadSavedEventsCity()
    if (saved?.city) {
      return { type: 'city', label: saved.city, city: saved.city }
    }

    const geo = await fetchVisitorGeo()
    if (geo?.country === 'US' && geo.lat != null && geo.lon != null) {
      const metro = findMetroAreaContaining(geo.lat, geo.lon)
      if (metro) {
        const probe = await getPublicEvents({
          areaSlug: metro.slug,
          limit: 1,
          dateRange: '30days',
        })
        if (probe.length > 0) {
          return { type: 'area', areaSlug: metro.slug, label: metro.name }
        }
      }
      const nearProbe = await getPublicEvents({
        near: { lat: geo.lat, lng: geo.lon, radiusMiles: NEARBY_EVENTS_RADIUS_MILES },
        limit: 1,
        dateRange: '30days',
      })
      if (nearProbe.length > 0) {
        return {
          type: 'near',
          lat: geo.lat,
          lng: geo.lon,
          label: geo.city?.trim() || 'you',
        }
      }
    }

    return { type: 'picker', keepLabel: null }
  }, [areaSlug, baseFilters.personName, citySlug, forcePicker])

  const bootstrapKey = `${citySlug ?? ''}|${areaSlug ?? ''}|${forcePicker}|${baseFilters.personName ?? ''}`

  useEffect(() => {
    if (!citySlug) {
      setLegacyCityChoices(null)
      setLegacyResolving(false)
      return
    }
    const parsed = parseEventCitySlug(citySlug)
    if (parsed.stateCode) {
      setLegacyCityChoices(null)
      setLegacyResolving(false)
      saveEventsCity(eventCityLabelFromSlug(citySlug))
      return
    }

    let cancelled = false
    setLegacyResolving(true)
    findEventCitiesForLegacySlug(citySlug)
      .then((matches) => {
        if (cancelled) return
        if (matches.length === 1 && matches[0].slug !== citySlug) {
          navigate(`/events/${matches[0].slug}`, { replace: true })
          return
        }
        if (matches.length > 1) {
          setLegacyCityChoices(matches)
          setLoading(false)
        } else {
          setLegacyCityChoices(null)
        }
        setLegacyResolving(false)
      })
      .catch(() => {
        if (!cancelled) setLegacyResolving(false)
      })

    return () => {
      cancelled = true
    }
  }, [citySlug, navigate])

  useEffect(() => {
    if (legacyResolving || legacyCityChoices) return

    let cancelled = false

    async function bootstrap() {
      setLoading(true)
      setError(null)
      try {
        const nextScope = await resolveInitialScope()
        if (cancelled) return
        setScope(nextScope)
        const result = await loadEventsForScope(nextScope, 0)
        if (cancelled) return
        if (result.counts) setCityCounts(result.counts)
        setEvents(result.rows)
        setHasMore(result.hasMore)
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load events')
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    void bootstrap()
    return () => {
      cancelled = true
    }
  }, [
    bootstrapKey,
    legacyResolving,
    legacyCityChoices,
    resolveInitialScope,
    loadEventsForScope,
  ])

  useEffect(() => {
    if (loading || !citySlug || legacyCityChoices || legacyResolving) return
    if (scope?.type !== 'city' || events.length > 0) return
    if (baseFilters.dateRange || baseFilters.type || baseFilters.freeOnly) return
    void getPublishedEventCountForCitySlug(citySlug).then((count) => {
      if (count > 0) {
        console.warn(
          `[attyc events] City page /events/${citySlug} loaded 0 events but picker count is ${count}.`,
        )
      }
    })
  }, [
    loading,
    citySlug,
    events.length,
    scope?.type,
    legacyCityChoices,
    legacyResolving,
    baseFilters.dateRange,
    baseFilters.type,
    baseFilters.freeOnly,
  ])

  const scopeRef = useRef(scope)
  scopeRef.current = scope

  useEffect(() => {
    const activeScope = scopeRef.current
    if (!activeScope || activeScope.type === 'picker') return
    let cancelled = false

    async function reloadFilters() {
      setLoading(true)
      setError(null)
      try {
        const result = await loadEventsForScope(activeScope!, 0)
        if (cancelled) return
        setEvents(result.rows)
        setHasMore(result.hasMore)
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load events')
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    void reloadFilters()
    return () => {
      cancelled = true
    }
  }, [
    baseFilters.type,
    baseFilters.freeOnly,
    baseFilters.dateRange,
    baseFilters.shopId,
    loadEventsForScope,
  ])

  const applyScope = useCallback(
    async (nextScope: BrowseScope) => {
      setLoading(true)
      setError(null)
      setScope(nextScope)
      try {
        const result = await loadEventsForScope(nextScope, 0)
        if (result.counts) setCityCounts(result.counts)
        setEvents(result.rows)
        setHasMore(result.hasMore)
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load events')
      } finally {
        setLoading(false)
      }
    },
    [loadEventsForScope],
  )

  function rememberPickerReturn(from: BrowseScope) {
    if (from.type === 'picker' || from.type === 'person') return
    const stored: StoredPickerReturn =
      from.type === 'city'
        ? { type: 'city', label: from.label, slug: from.slug, city: from.city }
        : from.type === 'area'
          ? { type: 'area', areaSlug: from.areaSlug, label: from.label }
          : { type: 'near', lat: from.lat, lng: from.lng, label: from.label }
    pickerReturnRef.current = stored
    pickerKeepRef.current = from.label
    storeEventsPickerReturn(from.label, stored)
  }

  function handleChangeArea() {
    if (scope && scope.type !== 'picker' && scope.type !== 'person') {
      rememberPickerReturn(scope)
    }
    clearSavedEventsCity()
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current)
        next.set('pick', '1')
        return next
      },
      { replace: true },
    )
    void applyScope({ type: 'picker', keepLabel: pickerKeepRef.current })
  }

  function handleKeepCurrent() {
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current)
        next.delete('pick')
        return next
      },
      { replace: true },
    )
    pickerKeepRef.current = null
    const restore = pickerReturnRef.current ?? loadEventsPickerReturn()
    pickerReturnRef.current = null
    clearEventsPickerReturn()
    if (restore) {
      if (restore.type === 'city') {
        saveEventsCity(restore.label)
      }
      void applyScope(restore)
      return
    }
    const label = scope?.type === 'picker' ? scope.keepLabel : null
    if (label) {
      saveEventsCity(label)
      void applyScope({ type: 'city', label, city: label })
    }
  }

  function handleNearYou(lat: number, lng: number) {
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current)
        next.delete('pick')
        return next
      },
      { replace: true },
    )
    pickerKeepRef.current = null
    pickerReturnRef.current = null
    clearEventsPickerReturn()
    const metro = findMetroAreaContaining(lat, lng)
    if (metro) {
      void applyScope({ type: 'area', areaSlug: metro.slug, label: metro.name })
      return
    }
    void applyScope({ type: 'near', lat, lng, label: 'you' })
  }

  async function handleLoadMore() {
    if (!scope || scope.type === 'picker') return
    setLoadingMore(true)
    setError(null)
    try {
      const next = await getPublicEvents({
        ...scopeToFilters(scope, baseFilters),
        limit: PAGE_SIZE,
        offset: events.length,
      })
      setEvents((current) => [...current, ...next])
      setHasMore(next.length >= PAGE_SIZE)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load more events')
    } finally {
      setLoadingMore(false)
    }
  }

  function updateParam(key: string, value: string | null) {
    setSearchParams((current) => {
      const next = new URLSearchParams(current)
      if (!value) next.delete(key)
      else next.set(key, value)
      return next
    })
  }

  const grouped = useMemo(() => {
    const map = new Map<string, ShopEventWithShop[]>()
    for (const event of events) {
      const key = eventDayKey(event.starts_at, event.timezone)
      const bucket = map.get(key) ?? []
      bucket.push(event)
      map.set(key, bucket)
    }
    return [...map.entries()]
  }, [events])

  const isPicker = scope?.type === 'picker'
  const pickerKeepLabel = scope?.type === 'picker' ? scope.keepLabel : null

  const heading = useMemo(() => {
    if (!scope || scope.type === 'picker') return 'Pick a city'
    if (scope.type === 'person') {
      const slug = authorSlug(scope.name)
      return (
        <>
          Events with{' '}
          {slug ? (
            <Link to={`/authors/${slug}`} className="events-person-author-link">
              {scope.name}
            </Link>
          ) : (
            scope.name
          )}
        </>
      )
    }
    const changeControl =
      !citySlug && !areaSlug ? (
        <button type="button" className="events-area-change" onClick={handleChangeArea}>
          Change
        </button>
      ) : (
        <Link
          to="/events?pick=1"
          className="events-area-change"
          onClick={() => {
            rememberPickerReturn(scope)
            clearSavedEventsCity()
          }}
        >
          Change
        </Link>
      )

    if (scope.type === 'area') {
      return (
        <>
          Events in the {scope.label}
          {changeControl}
        </>
      )
    }
    if (scope.type === 'near') {
      return (
        <>
          Events near {scope.label === 'you' ? 'you' : scope.label}
          {changeControl}
        </>
      )
    }
    return (
      <>
        Events in {scope.label}
        {changeControl}
      </>
    )
  }, [scope, areaSlug, citySlug])

  const pageTitle = useMemo(() => {
    if (areaSlug && scope?.type === 'area') {
      return `Bookstore & record shop events in ${scope.label} this week | Attyc`
    }
    if (citySlug) {
      return `Bookstore & record shop events in ${eventCityLabelFromSlug(citySlug)} this week | Attyc`
    }
    return 'Events | Attyc'
  }, [areaSlug, citySlug, scope])

  const canonicalPath = areaSlug
    ? `/events/area/${areaSlug}`
    : citySlug
      ? `/events/${citySlug}`
      : '/events'

  return (
    <section className="page events-page">
      <PageMeta
        title={pageTitle}
        description={
          scope?.type === 'area'
            ? `Upcoming readings, signings, and book clubs at indie shops in ${scope.label}.`
            : 'Upcoming readings, signings, and book clubs at independent bookstores and record shops.'
        }
        path={canonicalPath}
      />

      <h1 className="events-page-heading">{heading}</h1>

      {legacyCityChoices && legacyCityChoices.length > 1 ? (
        <section className="events-legacy-city-pick" aria-labelledby="legacy-city-heading">
          <h2 id="legacy-city-heading" className="events-legacy-city-heading">
            Which one?
          </h2>
          <p className="lead">Several cities share this name. Pick the one you mean.</p>
          <ul className="events-legacy-city-list">
            {legacyCityChoices.map((entry) => (
              <li key={entry.slug}>
                <Link to={`/events/${entry.slug}`}>
                  {formatEventCityLabel(entry.city, entry.state)} · {entry.count} event
                  {entry.count === 1 ? '' : 's'}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {isPicker ? (
        <p className="lead">Choose a city or area to see upcoming events at indie shops.</p>
      ) : (
        <p className="lead">Readings, signings, clubs, and in-store happenings.</p>
      )}

      {!legacyCityChoices && (!isPicker || baseFilters.personName) ? (
        <form className="events-filters" onSubmit={(event) => event.preventDefault()}>
          <label className="field">
            <span>Type</span>
            <select
              value={baseFilters.type ?? ''}
              onChange={(event) => updateParam('type', event.target.value || null)}
            >
              <option value="">All types</option>
              {SHOP_EVENT_TYPES.map((type) => (
                <option key={type} value={type}>
                  {SHOP_EVENT_TYPE_LABELS[type]}
                </option>
              ))}
            </select>
          </label>

          <label className="field events-filter-checkbox">
            <input
              type="checkbox"
              checked={Boolean(baseFilters.freeOnly)}
              onChange={(event) => updateParam('free', event.target.checked ? '1' : null)}
            />
            <span>Free only</span>
          </label>

          <div className="events-date-chips" role="group" aria-label="Date">
            {(
              [
                ['week', 'This week'],
                ['weekend', 'This weekend'],
                ['30days', 'Next 30 days'],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                className={
                  baseFilters.dateRange === value
                    ? 'events-date-chip events-date-chip-active'
                    : 'events-date-chip'
                }
                aria-pressed={baseFilters.dateRange === value}
                onClick={() =>
                  updateParam('date', baseFilters.dateRange === value ? null : value)
                }
              >
                {label}
              </button>
            ))}
          </div>
        </form>
      ) : null}

      {loading ? <LiveStatus message="Loading events…" /> : null}
      {error ? <LiveAlert message={error} /> : null}

      {isPicker && !loading && !baseFilters.personName ? (
        <EventsCityPicker
          cityCounts={cityCounts}
          keepCityLabel={pickerKeepLabel}
          onKeepCurrent={handleKeepCurrent}
          onNearYou={handleNearYou}
        />
      ) : null}

      {!legacyCityChoices && !loading && !isPicker && events.length === 0 ? (
        <div className="events-empty">
          <p>
            No events listed
            {scope && scope.type !== 'person' ? ` in ${scope.label}` : ''}{' '}
            yet.
          </p>
          <p>
            Know of one? Email <a href="mailto:hello@attyc.co">hello@attyc.co</a>.
          </p>
        </div>
      ) : null}

      {!legacyCityChoices && !loading && events.length > 0 ? (
        <div className="events-list events-list-compact">
          {grouped.map(([dayKey, dayEvents]) => (
            <section key={dayKey} className="events-day-group">
              <h2 className="events-day-heading">
                {formatEventDayHeading(dayEvents[0].starts_at, dayEvents[0].timezone)}
              </h2>
              <ul className="events-day-list">
                {dayEvents.map((event) => (
                  <li key={event.id}>
                    <EventCompactRow event={event} />
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      ) : null}

      {hasMore && !legacyCityChoices && !loading && !isPicker ? (
        <div className="events-load-more-wrap">
          <button
            type="button"
            className="button button-secondary"
            disabled={loadingMore}
            onClick={handleLoadMore}
          >
            {loadingMore ? 'Loading…' : 'Load more'}
          </button>
        </div>
      ) : null}

      {baseFilters.shopId ? (
        <p className="events-shop-filter-note">
          Showing events for one shop. <Link to="/events">See all events</Link>
        </p>
      ) : null}
    </section>
  )
}
