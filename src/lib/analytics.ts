import type { ContentReportType } from '../types/database'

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

export function trackSignUp(): void {
  trackEvent('sign_up')
}

export function trackShopAdded(shopType: string, inventory: string): void {
  trackEvent('shop_added', { shop_type: shopType, inventory })
}

export function trackReviewSubmitted(shopId: string): void {
  trackEvent('review_submitted', { shop_id: shopId })
}

export function trackReviewEdited(shopId: string): void {
  trackEvent('review_edited', { shop_id: shopId })
}

export function trackSearchPerformed(params: {
  search_type: 'text' | 'location'
  has_results: boolean
}): void {
  trackEvent('search_performed', params)
}

export function trackShopShared(params: {
  shop_id: string
  method: 'native_share' | 'copy_link'
}): void {
  trackEvent('shop_shared', params)
}

export function trackShopClosureReported(shopId: string): void {
  trackEvent('shop_closure_reported', { shop_id: shopId })
}

export function trackCommentPosted(shopId: string): void {
  trackEvent('comment_posted', { shop_id: shopId })
}

export function trackContentReported(params: {
  content_type: ContentReportType
  shop_id: string | null
}): void {
  trackEvent('content_reported', {
    content_type: params.content_type,
    shop_id: params.shop_id ?? undefined,
  })
}

export function trackVisitLogged(shopId: string, shopType: string): void {
  trackEvent('visit_logged', { shop_id: shopId, shop_type: shopType })
}

export function trackShopSaved(shopId: string, shopType: string): void {
  trackEvent('shop_saved', { shop_id: shopId, shop_type: shopType })
}

export function trackJournalSaved(params: {
  has_photo: boolean
  has_best_find: boolean
}): void {
  trackEvent('journal_saved', params)
}

export function trackDrawingSaved(params: {
  stroke_count_bucket: '1-10' | '11-50' | '51+'
}): void {
  trackEvent('drawing_saved', params)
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

export function trackAuthorFollow(): void {
  trackEvent('author_follow')
}

export function trackAuthorUnfollow(): void {
  trackEvent('author_unfollow')
}

export function trackAuthorPageView(): void {
  trackEvent('author_page_view')
}
