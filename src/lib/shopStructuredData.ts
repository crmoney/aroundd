import type { ShopReviewsData } from './reviews'
import { computeOverallScore } from './reviewScores'
import { absoluteImageUrl, absoluteUrl } from './site'
import type { Shop, Tag } from '../types/database'

const PRICE_RANGE_LABELS = ['$', '$$', '$$$'] as const

type PriceRangeLabel = (typeof PRICE_RANGE_LABELS)[number]

function isPriceRangeLabel(label: string): label is PriceRangeLabel {
  return (PRICE_RANGE_LABELS as readonly string[]).includes(label)
}

export function getShopPriceRange(
  shopTags: Pick<Tag, 'id' | 'label'>[] | undefined,
): PriceRangeLabel | null {
  if (!shopTags?.length) return null

  for (const tag of shopTags) {
    if (isPriceRangeLabel(tag.label)) {
      return tag.label
    }
  }

  return null
}

export function collectTagsForStructuredData(
  reviewsData: ShopReviewsData | null,
): Pick<Tag, 'id' | 'label'>[] {
  if (!reviewsData) return []

  const seen = new Set<string>()
  const tags: Pick<Tag, 'id' | 'label'>[] = []

  function addTag(tag: Pick<Tag, 'id' | 'label'>) {
    if (seen.has(tag.id)) return
    seen.add(tag.id)
    tags.push(tag)
  }

  for (const tag of reviewsData.shopTags) {
    addTag(tag)
  }

  for (const review of reviewsData.reviews) {
    for (const tag of review.tags) {
      addTag(tag)
    }
  }

  return tags
}

export function buildShopLocalBusinessJsonLd(
  shop: Shop,
  reviewsData: ShopReviewsData | null,
): Record<string, unknown> {
  const schema: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'Store',
    name: shop.name,
    url: absoluteUrl(`/shops/${shop.id}`),
  }

  const postalAddress: Record<string, string> = {
    '@type': 'PostalAddress',
  }

  if (shop.address) {
    postalAddress.streetAddress = shop.address
  }
  if (shop.city) {
    postalAddress.addressLocality = shop.city
  }
  if (shop.state) {
    postalAddress.addressRegion = shop.state
  }

  if (Object.keys(postalAddress).length > 1) {
    schema.address = postalAddress
  }

  if (shop.google_photo_url) {
    schema.image = absoluteImageUrl(shop.google_photo_url)
  }

  if (shop.phone) {
    schema.telephone = shop.phone
  }

  const priceRange = getShopPriceRange(collectTagsForStructuredData(reviewsData))
  if (priceRange) {
    schema.priceRange = priceRange
  }

  const reviewCount = reviewsData?.reviews.length ?? 0
  const ratingValue =
    reviewCount > 0 && reviewsData ? computeOverallScore(reviewsData.reviews) : null

  if (reviewCount > 0 && ratingValue != null) {
    schema.aggregateRating = {
      '@type': 'AggregateRating',
      ratingValue: Number(ratingValue.toFixed(1)),
      reviewCount,
      bestRating: 5,
      worstRating: 1,
    }
  }

  return schema
}
