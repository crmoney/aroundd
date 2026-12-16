import type { Review } from '../types/database'

export const RATING_CATEGORIES = [
  {
    key: 'selection',
    label: 'Selection',
    description: "How good and deep is what's on the shelves or in the bins?",
  },
  {
    key: 'atmosphere',
    label: 'Atmosphere',
    description: 'How does it feel to browse here?',
  },
  {
    key: 'pricing',
    label: 'Pricing',
    description: 'Are prices fair for what you get?',
  },
  {
    key: 'staff',
    label: 'Staff',
    description: 'Knowledgeable, helpful, great recommendations?',
  },
] as const

export type RatingCategory = (typeof RATING_CATEGORIES)[number]['key']

export type RatingAverages = Record<RatingCategory, number>

export function computeRatingAverages(
  reviews: Array<Pick<Review, RatingCategory>>,
): RatingAverages | null {
  if (reviews.length === 0) return null

  const totals = reviews.reduce(
    (acc, review) => ({
      selection: acc.selection + review.selection,
      atmosphere: acc.atmosphere + review.atmosphere,
      pricing: acc.pricing + review.pricing,
      staff: acc.staff + review.staff,
    }),
    {
      selection: 0,
      atmosphere: 0,
      pricing: 0,
      staff: 0,
    },
  )

  const count = reviews.length

  return {
    selection: totals.selection / count,
    atmosphere: totals.atmosphere / count,
    pricing: totals.pricing / count,
    staff: totals.staff / count,
  }
}

export function computeOverallScore(
  reviews: Array<Pick<Review, RatingCategory>>,
): number | null {
  const averages = computeRatingAverages(reviews)
  if (!averages) return null

  const values = RATING_CATEGORIES.map(({ key }) => averages[key])
  return values.reduce((sum, value) => sum + value, 0) / values.length
}
