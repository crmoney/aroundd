import type { PostgrestError } from '@supabase/supabase-js'
import { getProfilesByIds } from './profiles'
import { getReviewPhotoPublicUrl } from './reviewPhotos'
import { supabase } from './supabase'
import type { ContentReportType, PendingContentReport } from '../types/database'

type ContentReportShopRow = {
  id: string
  content_type: ContentReportType
  content_id: string
  shop_id: string | null
  reported_by: string
  reason: string | null
  status: string
  created_at: string
  reviewed_by: string | null
  reviewed_at: string | null
  shops: { name: string } | { name: string }[] | null
}

function shopNameFromRow(row: ContentReportShopRow): string {
  const shop = row.shops
  if (!shop) return 'Unknown shop'
  if (Array.isArray(shop)) return shop[0]?.name ?? 'Unknown shop'
  return shop.name
}

function formatSupabaseError(error: PostgrestError, fallback: string): string {
  const parts = [error.message, error.details, error.hint].filter(Boolean)
  return parts.length > 0 ? parts.join(' — ') : fallback
}

export async function hasPendingContentReport(
  contentType: ContentReportType,
  contentId: string,
  userId: string,
): Promise<boolean> {
  const { data, error } = await supabase
    .from('content_reports')
    .select('id')
    .eq('content_type', contentType)
    .eq('content_id', contentId)
    .eq('reported_by', userId)
    .eq('status', 'pending')
    .limit(1)
    .maybeSingle()

  if (error) throw new Error(formatSupabaseError(error, 'Failed to check report status'))
  return Boolean(data)
}

export async function submitContentReport(params: {
  contentType: ContentReportType
  contentId: string
  shopId: string | null
  userId: string
  reason: string
}): Promise<void> {
  const trimmedReason = params.reason.trim()

  const { error } = await supabase.from('content_reports').insert({
    content_type: params.contentType,
    content_id: params.contentId,
    shop_id: params.shopId,
    reported_by: params.userId,
    reason: trimmedReason || null,
    status: 'pending',
  })

  if (error) throw new Error(formatSupabaseError(error, 'Failed to submit content report'))
}

export async function getPendingContentReports(): Promise<PendingContentReport[]> {
  const { data, error } = await supabase
    .from('content_reports')
    .select(
      'id, content_type, content_id, shop_id, reported_by, reason, status, created_at, reviewed_by, reviewed_at, shops(name)',
    )
    .eq('status', 'pending')
    .order('created_at', { ascending: true })

  if (error) throw new Error(formatSupabaseError(error, 'Failed to load content reports'))

  const rows = (data ?? []) as ContentReportShopRow[]
  const reviewIds = rows
    .filter((row) => row.content_type === 'review')
    .map((row) => row.content_id)
  const commentIds = rows
    .filter((row) => row.content_type === 'comment')
    .map((row) => row.content_id)
  const feedPostIds = rows
    .filter((row) => row.content_type === 'feed_post')
    .map((row) => row.content_id)
  const feedPostCommentIds = rows
    .filter((row) => row.content_type === 'feed_post_comment')
    .map((row) => row.content_id)

  const [reviewsResult, commentsResult, feedPostsResult, feedPostCommentsResult] =
    await Promise.all([
    reviewIds.length > 0
      ? supabase.from('reviews').select('id, note').in('id', reviewIds)
      : Promise.resolve({ data: [], error: null }),
    commentIds.length > 0
      ? supabase.from('shop_comments').select('id, body').in('id', commentIds)
      : Promise.resolve({ data: [], error: null }),
    feedPostIds.length > 0
      ? supabase.from('feed_posts').select('id, body').in('id', feedPostIds)
      : Promise.resolve({ data: [], error: null }),
    feedPostCommentIds.length > 0
      ? supabase.from('feed_post_comments').select('id, body').in('id', feedPostCommentIds)
      : Promise.resolve({ data: [], error: null }),
  ])

  if (reviewsResult.error) {
    throw new Error(formatSupabaseError(reviewsResult.error, 'Failed to load review previews'))
  }
  if (commentsResult.error) {
    throw new Error(formatSupabaseError(commentsResult.error, 'Failed to load comment previews'))
  }
  if (feedPostsResult.error) {
    throw new Error(formatSupabaseError(feedPostsResult.error, 'Failed to load feed post previews'))
  }
  if (feedPostCommentsResult.error) {
    throw new Error(
      formatSupabaseError(feedPostCommentsResult.error, 'Failed to load feed comment previews'),
    )
  }

  type ReviewPreviewRow = { id: string; note: string | null; photo_path: string | null }
  const reviewRows = (reviewsResult.data ?? []) as ReviewPreviewRow[]

  const reviewNotes = new Map(reviewRows.map((review) => [review.id, review.note ?? '']))
  const reviewPhotoUrls = new Map(
    reviewRows.map((review) => [review.id, getReviewPhotoPublicUrl(review.photo_path)]),
  )
  const commentBodies = new Map(
    (commentsResult.data ?? []).map((comment) => [comment.id, comment.body ?? '']),
  )
  const feedPostBodies = new Map(
    (feedPostsResult.data ?? []).map((post) => [post.id, post.body ?? '']),
  )
  const feedPostCommentBodies = new Map(
    (feedPostCommentsResult.data ?? []).map((comment) => [comment.id, comment.body ?? '']),
  )

  const reporterIds = rows
    .map((row) => row.reported_by)
    .filter((userId): userId is string => userId != null)
  const reporterProfiles = await getProfilesByIds(reporterIds)

  return rows.map((row) => {
    const contentPreview =
      row.content_type === 'review'
        ? reviewNotes.get(row.content_id) ?? '(Review unavailable)'
        : row.content_type === 'comment'
          ? commentBodies.get(row.content_id) ?? '(Comment unavailable)'
          : row.content_type === 'feed_post'
            ? feedPostBodies.get(row.content_id) ?? '(Post unavailable)'
            : feedPostCommentBodies.get(row.content_id) ?? '(Comment unavailable)'

    return {
      id: row.id,
      content_type: row.content_type,
      content_id: row.content_id,
      shop_id: row.shop_id,
      reported_by: row.reported_by,
      reason: row.reason,
      status: 'pending' as const,
      created_at: row.created_at,
      reviewed_by: row.reviewed_by,
      reviewed_at: row.reviewed_at,
      shop_name: shopNameFromRow(row) ?? 'No shop tagged',
      content_preview: contentPreview,
      reporter_display_name: reporterProfiles.get(row.reported_by)?.display_name ?? null,
      review_photo_url:
        row.content_type === 'review'
          ? (reviewPhotoUrls.get(row.content_id) ?? null)
          : null,
    }
  })
}

export async function removeReportedContent(reportId: string): Promise<void> {
  if (!reportId.trim()) {
    throw new Error('Missing content report id')
  }

  const { error } = await supabase.rpc('remove_reported_content', {
    report_id: reportId,
  })

  if (error) {
    throw new Error(formatSupabaseError(error, 'Failed to remove reported content'))
  }
}

export async function dismissContentReport(reportId: string): Promise<void> {
  if (!reportId.trim()) {
    throw new Error('Missing content report id')
  }

  const { error } = await supabase.rpc('dismiss_content_report', {
    report_id: reportId,
  })

  if (error) {
    throw new Error(formatSupabaseError(error, 'Failed to dismiss content report'))
  }
}
