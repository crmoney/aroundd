import type { PostgrestError } from '@supabase/supabase-js'
import { formatRelativeNotificationTime } from './notifications'
import { getFollowedUserIds } from './follows'
import { type ImageUploadOptions, requestImageModeration } from './moderateImage'
import { getProfilesByIds, type PublicProfile } from './profiles'
import { resizeImageForUpload } from './resizeImage'
import { supabase } from './supabase'
import type { FeedPost, FeedPostComment } from '../types/database'

const FEED_POSTS_BUCKET = 'feed-posts'
const MAX_PHOTO_BYTES = 5 * 1024 * 1024
export const FEED_PAGE_SIZE = 20

const ALLOWED_PHOTO_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/heic',
  'image/heif',
])

export type FeedPostDisplay = FeedPost & {
  author: PublicProfile | null
  shop_name: string | null
}

export type FeedPostPreview = FeedPostDisplay & {
  comment_count: number
}

export type FeedPostsPageResult = {
  posts: FeedPostPreview[]
  hasMore: boolean
}

export type FeedPostCommentDisplay = FeedPostComment & {
  author: PublicProfile | null
}

export type UpdateFeedPostInput = {
  body: string
  shopId: string | null
  price: number | null
  photoFile: File | null
  removePhoto: boolean
}

export function isFeedContentAuthor(
  currentUserId: string | null | undefined,
  authorUserId: string | null | undefined,
): boolean {
  if (!currentUserId || !authorUserId) return false
  return currentUserId === authorUserId
}

export type CreateFeedPostInput = {
  body: string
  shopId: string | null
  price: number | null
  photoFile: File | null
}

function formatSupabaseError(error: PostgrestError, fallback: string): string {
  const parts = [error.message, error.details, error.hint].filter(Boolean)
  return parts.length > 0 ? parts.join(' — ') : fallback
}

export function formatFeedPostPrice(price: number): string {
  const hasCents = Math.round(price * 100) % 100 !== 0
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: hasCents ? 2 : 0,
    maximumFractionDigits: hasCents ? 2 : 0,
  }).format(price)
}

export function formatFeedPostTime(isoDate: string): string {
  return formatRelativeNotificationTime(isoDate)
}

export function validateFeedPostPhoto(file: File): void {
  const isAllowedType =
    ALLOWED_PHOTO_TYPES.has(file.type) ||
    (file.type.startsWith('image/') && file.type !== 'image/svg+xml')

  if (!isAllowedType) {
    throw new Error('Please choose a JPEG, PNG, WebP, or GIF image.')
  }

  if (file.size > MAX_PHOTO_BYTES) {
    throw new Error('Image must be 5 MB or smaller.')
  }
}

async function uploadFeedPostPhoto(userId: string, file: File): Promise<string> {
  validateFeedPostPhoto(file)

  const resized = await resizeImageForUpload(file)
  const path = `${userId}/${crypto.randomUUID()}.jpg`
  const { error: uploadError } = await supabase.storage
    .from(FEED_POSTS_BUCKET)
    .upload(path, resized, { upsert: false, contentType: 'image/jpeg' })

  if (uploadError) {
    throw new Error(
      `Photo upload failed (Supabase Storage bucket "${FEED_POSTS_BUCKET}"): ${uploadError.message}`,
    )
  }

  const { data } = supabase.storage.from(FEED_POSTS_BUCKET).getPublicUrl(path)
  return data.publicUrl
}

type FeedPostRow = FeedPost & {
  shops: { name: string } | { name: string }[] | null
}

function shopNameFromRow(row: FeedPostRow): string | null {
  const shop = row.shops
  if (!shop) return null
  if (Array.isArray(shop)) return shop[0]?.name ?? null
  return shop.name
}

async function mapFeedPostRow(row: FeedPostRow): Promise<FeedPostDisplay> {
  const profileMap = await getProfilesByIds([row.user_id])
  return mapFeedPostRowWithProfiles(row, profileMap)
}

function mapFeedPostRowWithProfiles(
  row: FeedPostRow,
  profileMap: Map<string, PublicProfile>,
): FeedPostDisplay {
  return {
    id: row.id,
    user_id: row.user_id,
    shop_id: row.shop_id,
    photo_url: row.photo_url,
    price: row.price == null ? null : Number(row.price),
    body: row.body,
    created_at: row.created_at,
    is_removed: row.is_removed,
    author: profileMap.get(row.user_id) ?? null,
    shop_name: shopNameFromRow(row),
  }
}

async function attachCommentCounts(posts: FeedPostDisplay[]): Promise<FeedPostPreview[]> {
  if (posts.length === 0) return []

  const postIds = posts.map((post) => post.id)
  const { data, error } = await supabase
    .from('feed_post_comments')
    .select('feed_post_id')
    .in('feed_post_id', postIds)
    .eq('is_removed', false)

  if (error) throw new Error(formatSupabaseError(error, 'Failed to load comment counts'))

  const counts = new Map<string, number>()
  for (const row of data ?? []) {
    counts.set(row.feed_post_id, (counts.get(row.feed_post_id) ?? 0) + 1)
  }

  return posts.map((post) => ({
    ...post,
    comment_count: counts.get(post.id) ?? 0,
  }))
}

export async function getFeedPostsPage(options: {
  offset?: number
  limit?: number
  followingUserId?: string
}): Promise<FeedPostsPageResult> {
  const offset = options.offset ?? 0
  const limit = options.limit ?? FEED_PAGE_SIZE
  const end = offset + limit - 1

  let query = supabase
    .from('feed_posts')
    .select('*, shops(name)')
    .eq('is_removed', false)
    .order('created_at', { ascending: false })

  if (options.followingUserId) {
    const followedIds = await getFollowedUserIds(options.followingUserId)
    if (followedIds.length === 0) {
      return { posts: [], hasMore: false }
    }
    query = query.in('user_id', followedIds)
  }

  const { data, error } = await query.range(offset, end)

  if (error) throw new Error(formatSupabaseError(error, 'Failed to load feed posts'))

  const rows = (data ?? []) as FeedPostRow[]
  const profileMap = await getProfilesByIds(rows.map((row) => row.user_id))
  const posts = rows.map((row) => mapFeedPostRowWithProfiles(row, profileMap))
  const postsWithCounts = await attachCommentCounts(posts)

  return {
    posts: postsWithCounts,
    hasMore: rows.length === limit,
  }
}

export async function getFeedPostById(postId: string): Promise<FeedPostDisplay | null> {
  const { data, error } = await supabase
    .from('feed_posts')
    .select('*, shops(name)')
    .eq('id', postId)
    .eq('is_removed', false)
    .maybeSingle()

  if (error) throw new Error(formatSupabaseError(error, 'Failed to load post'))
  if (!data) return null

  return mapFeedPostRow(data as FeedPostRow)
}

export async function createFeedPost(
  userId: string,
  input: CreateFeedPostInput,
  options?: ImageUploadOptions,
): Promise<string> {
  const body = input.body.trim()
  if (!body) {
    throw new Error('Caption is required')
  }

  let photoUrl: string | null = null
  if (input.photoFile) {
    photoUrl = await uploadFeedPostPhoto(userId, input.photoFile)
  }

  const { data, error } = await supabase
    .from('feed_posts')
    .insert({
      user_id: userId,
      shop_id: input.shopId,
      photo_url: photoUrl,
      price: input.price,
      body,
    })
    .select('id')
    .single()

  if (error) throw new Error(formatSupabaseError(error, 'Failed to create post'))

  if (photoUrl) {
    requestImageModeration(
      {
        imageUrl: photoUrl,
        sourceType: 'feed_post_photo',
        sourceId: data.id,
        uploadedBy: userId,
      },
      options?.onImageFlagged,
    )
  }

  return data.id
}

export async function removeFeedPost(postId: string): Promise<void> {
  const { error } = await supabase.rpc('delete_own_feed_post', {
    post_id: postId,
  })

  if (error) throw new Error(formatSupabaseError(error, 'Failed to delete post'))
}

export async function updateFeedPost(
  postId: string,
  userId: string,
  input: UpdateFeedPostInput,
  options?: ImageUploadOptions,
): Promise<FeedPostDisplay> {
  const body = input.body.trim()
  if (!body) {
    throw new Error('Caption is required')
  }

  const updatePayload: {
    body: string
    price: number | null
    shop_id: string | null
    photo_url?: string | null
  } = {
    body,
    price: input.price,
    shop_id: input.shopId,
  }

  if (input.removePhoto) {
    updatePayload.photo_url = null
  } else if (input.photoFile) {
    updatePayload.photo_url = await uploadFeedPostPhoto(userId, input.photoFile)
  }

  const uploadedPhotoUrl = input.photoFile ? updatePayload.photo_url : null

  const { data, error } = await supabase
    .from('feed_posts')
    .update(updatePayload)
    .eq('id', postId)
    .eq('user_id', userId)
    .select('*, shops(name)')
    .single()

  if (error) throw new Error(formatSupabaseError(error, 'Failed to update post'))

  if (uploadedPhotoUrl) {
    requestImageModeration(
      {
        imageUrl: uploadedPhotoUrl,
        sourceType: 'feed_post_photo',
        sourceId: postId,
        uploadedBy: userId,
      },
      options?.onImageFlagged,
    )
  }

  return mapFeedPostRow(data as FeedPostRow)
}

export async function getFeedPostComments(postId: string): Promise<FeedPostCommentDisplay[]> {
  const { data, error } = await supabase
    .from('feed_post_comments')
    .select('*')
    .eq('feed_post_id', postId)
    .eq('is_removed', false)
    .order('created_at', { ascending: true })

  if (error) throw new Error(formatSupabaseError(error, 'Failed to load comments'))

  const comments = data ?? []
  const profileMap = await getProfilesByIds(comments.map((comment) => comment.user_id))

  return comments.map((comment) => ({
    ...comment,
    author: profileMap.get(comment.user_id) ?? null,
  }))
}

export async function addFeedPostComment(
  postId: string,
  userId: string,
  body: string,
): Promise<void> {
  const trimmed = body.trim()
  if (!trimmed) {
    throw new Error('Comment cannot be empty')
  }

  const { error } = await supabase.from('feed_post_comments').insert({
    feed_post_id: postId,
    user_id: userId,
    body: trimmed,
  })

  if (error) throw new Error(formatSupabaseError(error, 'Failed to post comment'))
}

export async function removeFeedPostComment(commentId: string): Promise<void> {
  const { error } = await supabase
    .from('feed_post_comments')
    .update({ is_removed: true })
    .eq('id', commentId)

  if (error) throw new Error(formatSupabaseError(error, 'Failed to delete comment'))
}
