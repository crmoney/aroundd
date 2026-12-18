export const SHOP_EVENT_TYPES = [
  'live_music',
  'trivia',
  'comedy',
  'art',
  'market',
  'festival',
  'food_drink',
  'outdoors',
  'fitness',
  'community',
  'family',
  'workshop',
  'nightlife',
  'other',
] as const

export type ShopEventType = (typeof SHOP_EVENT_TYPES)[number]

export const SHOP_EVENT_TYPE_LABELS: Record<ShopEventType, string> = {
  live_music: 'Live music',
  trivia: 'Trivia',
  comedy: 'Comedy',
  art: 'Art',
  market: 'Market',
  festival: 'Festival',
  food_drink: 'Food & drink',
  outdoors: 'Outdoors',
  fitness: 'Fitness',
  community: 'Community',
  family: 'Family',
  workshop: 'Workshop',
  nightlife: 'Nightlife',
  other: 'Other',
}

export function eventTypeLabel(type: string): string {
  if ((SHOP_EVENT_TYPES as readonly string[]).includes(type)) {
    return SHOP_EVENT_TYPE_LABELS[type as ShopEventType]
  }
  return 'Event'
}

export type ShopEventStatus = 'published' | 'cancelled' | 'hidden' | 'pending'

export type ShopEventSourceKind = 'manual' | 'link_import' | 'auto'

export const EVENT_SOURCE_KINDS = ['venue_page', 'calendar_feed', 'town_calendar'] as const

export type EventSourceKind = (typeof EVENT_SOURCE_KINDS)[number]

export const EVENT_SOURCE_KIND_LABELS: Record<EventSourceKind, string> = {
  venue_page: 'Venue page',
  calendar_feed: 'Calendar feed',
  town_calendar: 'Town calendar',
}

export type ShopEventSourceStatus =
  | 'ok'
  | 'no_events_found'
  | 'blocked_url'
  | 'robots_disallowed'
  | 'timeout'
  | 'not_supported'
  | 'fetch_failed'
  | 'rate_limited'
  | 'dns_not_found'
  | 'tls_error'
  | 'not_html'
  | 'too_large'
  | `http_${number}`

export type ShopEvent = {
  id: string
  shop_id: string | null
  town: string | null
  venue_name: string | null
  venue_address: string | null
  source_id: string | null
  title: string
  event_type: ShopEventType
  people: string[]
  starts_at: string
  ends_at: string | null
  timezone: string
  is_free: boolean
  price_text: string | null
  event_url: string | null
  description: string | null
  status: ShopEventStatus
  source: ShopEventSourceKind
  source_url: string | null
  external_id: string | null
  edited_manually: boolean
  people_from_title: boolean
  last_seen_at: string | null
  created_by: string | null
  created_at: string
  updated_at: string
}

export type ShopEventSource = {
  id: string
  shop_id: string | null
  town: string | null
  kind: EventSourceKind
  label: string | null
  auto_publish: boolean
  url: string
  active: boolean
  last_checked_at: string | null
  last_status: ShopEventSourceStatus | null
  last_error: string | null
  last_found_count: number | null
  consecutive_failures: number
  created_at: string
}

export type ShopEventSourceWithShop = ShopEventSource & {
  shop: {
    id: string
    name: string
    city: string | null
    state: string | null
    town: string | null
  } | null
}

export type EventShop = {
  id: string
  name: string
  city: string | null
  state: string | null
  address: string
  google_place_id: string | null
  is_closed: boolean
  is_archived: boolean
}

export type ShopEventWithShop = ShopEvent & {
  shop: EventShop
}

/** Admin views also include town-wide events that aren't attached to a place. */
export type AdminShopEvent = ShopEvent & {
  shop: EventShop | null
}

export type ShopEventInput = {
  shop_id: string | null
  title: string
  event_type: ShopEventType
  people: string[]
  starts_at: string
  ends_at: string | null
  timezone: string
  is_free: boolean
  price_text: string | null
  event_url: string | null
  description: string | null
  status: ShopEventStatus
}
