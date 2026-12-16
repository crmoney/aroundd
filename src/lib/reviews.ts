import { computeRatingAverages, type RatingAverages } from './reviewScores'
import { getProfilesByIds, type PublicProfile } from './profiles'
import { getReviewPhotoPublicUrl } from './reviewPhotos'
import { supabase } from './supabase'
import type { Review, Tag } from '../types/database'

export type ReviewDisplay = Review & {
  tags: Pick<Tag, 'id' | 'label'>[]
  photoUrl: string | null
  author: PublicProfile | null
}

export type ShopReviewsData = {
  reviews: ReviewDisplay[]
  shopTags: Pick<Tag, 'id' | 'label'>[]
  averages: RatingAverages | null
}

function dedupeTags(tags: Pick<Tag, 'id' | 'label'>[]): Pick<Tag, 'id' | 'label'>[] {
  const seen = new Set<string>()
  return tags
    .filter((tag) => {
      if (seen.has(tag.id)) return false
      seen.add(tag.id)
      return true
    })
    .sort((a, b) => a.label.localeCompare(b.label))
}

type TagRow = {
  tag_id: string
  tags: { id: string; label: string } | { id: string; label: string }[] | null
}

function tagsFromRows(rows: TagRow[]): Pick<Tag, 'id' | 'label'>[] {
  return rows.flatMap((row) => {
    const tag = row.tags
    if (!tag) return []
    if (Array.isArray(tag)) {
      return tag.map((item) => ({ id: item.id, label: item.label }))
    }
    return [{ id: tag.id, label: tag.label }]
  })
}

export { getLatestReviewPhotoUrlsByShopIds } from './shopReviewStats'

export async function getShopReviews(shopId: string): Promise<ShopReviewsData> {
  const [reviewsResult, shopTagsResult] = await Promise.all([
    supabase
      .from('reviews')
      .select('*')
      .eq('shop_id', shopId)
      .eq('is_removed', false)
      .order('created_at', { ascending: false }),
    supabase.from('shop_tags').select('tag_id, tags(id, label)').eq('shop_id', shopId),
  ])

  if (reviewsResult.error) throw reviewsResult.error
  if (shopTagsResult.error) throw shopTagsResult.error

  const reviews = reviewsResult.data ?? []
  const profileMap = await getProfilesByIds(
    reviews
      .map((review) => review.user_id)
      .filter((userId): userId is string => userId != null),
  )

  const shopTags = dedupeTags(tagsFromRows((shopTagsResult.data ?? []) as TagRow[]))

  const reviewsWithDetails: ReviewDisplay[] = reviews.map((review) => ({
    ...review,
    tags: reviews.length === 1 ? shopTags : [],
    photoUrl: getReviewPhotoPublicUrl(review.photo_path),
    author: review.user_id ? (profileMap.get(review.user_id) ?? null) : null,
  }))

  return {
    reviews: reviewsWithDetails,
    shopTags,
    averages: computeRatingAverages(reviews),
  }
}
