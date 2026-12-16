import type { PostgrestError } from '@supabase/supabase-js'
import { chunkArray } from './chunkIn'
import { formatRelativeNotificationTime } from './notifications'
import { getProfilesByIds } from './profiles'
import { supabase } from './supabase'
import type { FlaggedImageSourceType, PendingFlaggedImage } from '../types/database'

type FlaggedImageRow = {
  id: string
  image_url: string
  source_type: FlaggedImageSourceType
  source_id: string
  uploaded_by: string | null
  safe_search_result: unknown
  status: 'pending'
  created_at: string
  reviewed_by: string | null
  reviewed_at: string | null
}

type SafeSearchLikelihood =
  | 'UNKNOWN'
  | 'VERY_UNLIKELY'
  | 'UNLIKELY'
  | 'POSSIBLE'
  | 'LIKELY'
  | 'VERY_LIKELY'

type SafeSearchAnnotation = Partial<
  Record<'adult' | 'violence' | 'racy' | 'medical' | 'spoof', SafeSearchLikelihood>
>

function formatSupabaseError(error: PostgrestError, fallback: string): string {
  const parts = [error.message, error.details, error.hint].filter(Boolean)
  return parts.length > 0 ? parts.join(' — ') : fallback
}

function extractSafeSearchAnnotation(result: unknown): SafeSearchAnnotation | null {
  if (!result || typeof result !== 'object') return null

  const record = result as {
    responses?: Array<{ safeSearchAnnotation?: SafeSearchAnnotation }>
    safeSearchAnnotation?: SafeSearchAnnotation
  }

  return record.responses?.[0]?.safeSearchAnnotation ?? record.safeSearchAnnotation ?? null
}

export function summarizeSafeSearchResult(result: unknown): string {
  const annotation = extractSafeSearchAnnotation(result)
  if (!annotation) return 'No SafeSearch data'

  const labels: Record<keyof SafeSearchAnnotation, string> = {
    adult: 'Adult',
    violence: 'Violence',
    racy: 'Racy',
    medical: 'Medical',
    spoof: 'Spoof',
  }

  const parts = (Object.keys(labels) as Array<keyof SafeSearchAnnotation>)
    .map((key) => {
      const rating = annotation[key]
      if (!rating || rating === 'UNKNOWN') return null
      return `${labels[key]}: ${rating.replace(/_/g, ' ')}`
    })
    .filter(Boolean)

  return parts.length > 0 ? parts.join(', ') : 'No notable ratings'
}

function sourceTypeLabel(sourceType: FlaggedImageSourceType): string {
  switch (sourceType) {
    case 'shop_photo':
      return 'Shop photo'
    case 'review_photo':
      return 'Review photo'
    case 'feed_post_photo':
      return 'Feed post photo'
    case 'avatar':
      return 'Avatar'
  }
}

function contentLinkForRow(
  row: FlaggedImageRow,
  shopIdByPhotoId: Map<string, string>,
  shopIdByReviewId: Map<string, string>,
): { path: string; label: string } {
  switch (row.source_type) {
    case 'feed_post_photo':
      return {
        path: `/feed/posts/${row.source_id}`,
        label: 'View feed post',
      }
    case 'avatar':
      return {
        path: `/profile/${row.source_id}`,
        label: 'View profile',
      }
    case 'shop_photo': {
      const shopId = shopIdByPhotoId.get(row.source_id) ?? row.source_id
      return {
        path: `/shops/${shopId}`,
        label: 'View shop',
      }
    }
    case 'review_photo': {
      const shopId = shopIdByReviewId.get(row.source_id)
      return {
        path: shopId ? `/shops/${shopId}` : '/shops',
        label: 'View shop',
      }
    }
  }
}

export function formatFlaggedImageTime(isoDate: string): string {
  return formatRelativeNotificationTime(isoDate)
}

export { sourceTypeLabel }

export async function getPendingFlaggedImages(): Promise<PendingFlaggedImage[]> {
  const { data, error } = await supabase
    .from('flagged_images')
    .select(
      'id, image_url, source_type, source_id, uploaded_by, safe_search_result, status, created_at, reviewed_by, reviewed_at',
    )
    .eq('status', 'pending')
    .order('created_at', { ascending: true })

  if (error) throw new Error(formatSupabaseError(error, 'Failed to load flagged images'))

  const rows = (data ?? []) as FlaggedImageRow[]
  const shopPhotoIds = rows
    .filter((row) => row.source_type === 'shop_photo')
    .map((row) => row.source_id)
  const reviewPhotoIds = rows
    .filter((row) => row.source_type === 'review_photo')
    .map((row) => row.source_id)

  const shopIdByPhotoId = new Map<string, string>()
  for (const chunk of chunkArray(shopPhotoIds)) {
    const { data: shopPhotos, error: shopPhotosError } = await supabase
      .from('shop_photos')
      .select('id, shop_id')
      .in('id', chunk)

    if (shopPhotosError) {
      throw new Error(formatSupabaseError(shopPhotosError, 'Failed to load shop photo references'))
    }

    for (const shopPhoto of shopPhotos ?? []) {
      shopIdByPhotoId.set(shopPhoto.id, shopPhoto.shop_id)
    }
  }

  const shopIdByReviewId = new Map<string, string>()
  for (const chunk of chunkArray(reviewPhotoIds)) {
    const { data: reviews, error: reviewsError } = await supabase
      .from('reviews')
      .select('id, shop_id')
      .in('id', chunk)

    if (reviewsError) {
      throw new Error(formatSupabaseError(reviewsError, 'Failed to load review references'))
    }

    for (const review of reviews ?? []) {
      shopIdByReviewId.set(review.id, review.shop_id)
    }
  }

  const uploaderIds = rows
    .map((row) => row.uploaded_by)
    .filter((userId): userId is string => userId != null)
  const uploaderProfiles = await getProfilesByIds(uploaderIds)

  return rows.map((row) => {
    const contentLink = contentLinkForRow(row, shopIdByPhotoId, shopIdByReviewId)

    return {
      ...row,
      uploader_display_name: row.uploaded_by
        ? (uploaderProfiles.get(row.uploaded_by)?.display_name ?? null)
        : null,
      content_link_path: contentLink.path,
      content_link_label: contentLink.label,
      safe_search_summary: summarizeSafeSearchResult(row.safe_search_result),
    }
  })
}

export async function approveFlaggedImage(
  flaggedImageId: string,
  reviewerId: string,
): Promise<void> {
  if (!flaggedImageId.trim()) {
    throw new Error('Missing flagged image id')
  }

  const { error } = await supabase
    .from('flagged_images')
    .update({
      status: 'approved',
      reviewed_by: reviewerId,
      reviewed_at: new Date().toISOString(),
    })
    .eq('id', flaggedImageId)
    .eq('status', 'pending')

  if (error) throw new Error(formatSupabaseError(error, 'Failed to approve flagged image'))
}

export async function removeFlaggedImage(flaggedImageId: string): Promise<void> {
  if (!flaggedImageId.trim()) {
    throw new Error('Missing flagged image id')
  }

  const { error } = await supabase.rpc('remove_flagged_image', {
    flagged_image_id: flaggedImageId,
  })

  if (error) throw new Error(formatSupabaseError(error, 'Failed to remove flagged image'))
}
