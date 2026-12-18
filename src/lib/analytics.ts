export function getGaMeasurementId(): string | undefined {
  const id = import.meta.env.VITE_GA_MEASUREMENT_ID?.trim()
  return id || undefined
}

export function isAnalyticsEnabled(): boolean {
  if (!import.meta.env.PROD) return false
  if (!getGaMeasurementId()) return false
  if (typeof window === 'undefined') return false

  const host = window.location.hostname
  return host !== 'localhost' && host !== '127.0.0.1'
}

type EventParams = Record<string, string | number | boolean | undefined>

function trackEvent(eventName: string, params?: EventParams): void {
  if (!isAnalyticsEnabled()) return

  const measurementId = getGaMeasurementId()
  if (!measurementId || typeof window.gtag !== 'function') return

  window.gtag('event', eventName, {
    ...params,
    send_to: measurementId,
  })
}

export function trackPageView(path: string): void {
  trackEvent('page_view', {
    page_path: path,
    page_location: window.location.href,
    page_title: document.title,
  })
}

export function trackPlaceAdded(placeId: string): void {
  trackEvent('place_added', { place_id: placeId })
}

export function trackPlaceShared(params: {
  place_id: string
  method: 'native_share' | 'copy_link'
}): void {
  trackEvent('place_shared', params)
}

export function trackEventView(params: { event_type: string }): void {
  trackEvent('event_view', params)
}

export function trackEventOutboundClick(params: {
  event_type: string
  has_people: boolean
}): void {
  trackEvent('event_outbound_click', params)
}
