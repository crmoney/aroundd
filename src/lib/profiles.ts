import { chunkArray } from './chunkIn'
import { type ImageUploadOptions, requestImageModeration } from './moderateImage'
import { AVATAR_MAX_LONGEST_EDGE, resizeImageForUpload } from './resizeImage'
import { computeOverallScore } from './reviewScores'
import { supabase } from './supabase'
import type { Profile, ProfileUpdateInput, Review } from '../types/database'

const AVATARS_BUCKET = 'avatars'
const MAX_AVATAR_BYTES = 5 * 1024 * 1024

const ALLOWED_AVATAR_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/heic',
  'image/heif',
])

export type PublicProfile = Pick<Profile, 'id' | 'display_name' | 'avatar_url'>

export type ProfileReview = {
  id: string
  shop_id: string
  shop_name: string
  note: string | null
  overall_score: number
  created_at: string
}

export function getDisplayName(profile: Pick<Profile, 'display_name'> | null | undefined): string {
  const name = profile?.display_name?.trim()
  return name || 'Anonymous'
}

export async function getProfile(userId: string): Promise<Profile | null> {
  const { data, error } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle()

  if (error) throw error
  return data
}

export async function createProfile(userId: string, displayName: string): Promise<void> {
  const trimmedName = displayName.trim()
  if (!trimmedName) {
    throw new Error('Display name is required')
  }

  const { error } = await supabase.from('profiles').insert({
    id: userId,
    display_name: trimmedName,
    avatar_url: null,
    bio: null,
  })

  if (error) {
    if (error.code === '23505') return
    throw error
  }
}

export function validateAvatarFile(file: File): void {
  const isAllowedType =
    ALLOWED_AVATAR_TYPES.has(file.type) ||
    (file.type.startsWith('image/') && file.type !== 'image/svg+xml')

  if (!isAllowedType) {
    throw new Error('Please choose a JPEG, PNG, WebP, or GIF image.')
  }

  if (file.size > MAX_AVATAR_BYTES) {
    throw new Error('Image must be 5 MB or smaller.')
  }
}

export async function uploadAvatar(
  userId: string,
  file: File,
  options?: ImageUploadOptions,
): Promise<string> {
  validateAvatarFile(file)

  const resized = await resizeImageForUpload(file, {
    maxEdge: AVATAR_MAX_LONGEST_EDGE,
    strictTypes: false,
  })
  const path = `${userId}/${crypto.randomUUID()}.jpg`

  const { error: uploadError } = await supabase.storage
    .from(AVATARS_BUCKET)
    .upload(path, resized, { upsert: false, contentType: 'image/jpeg' })

  if (uploadError) {
    throw new Error(
      `Avatar upload failed (Supabase Storage bucket "${AVATARS_BUCKET}"): ${uploadError.message}`,
    )
  }

  const { data } = supabase.storage.from(AVATARS_BUCKET).getPublicUrl(path)
  const publicUrl = data.publicUrl

  requestImageModeration(
    {
      imageUrl: publicUrl,
      sourceType: 'avatar',
      sourceId: userId,
      uploadedBy: userId,
    },
    options?.onImageFlagged,
  )

  return publicUrl
}

export async function updateProfile(userId: string, input: ProfileUpdateInput): Promise<Profile> {
  const displayName = input.display_name.trim()
  if (!displayName) {
    throw new Error('Display name is required')
  }

  const { data, error } = await supabase
    .from('profiles')
    .update({
      display_name: displayName,
      avatar_url: input.avatar_url.trim() || null,
      bio: input.bio.trim() || null,
    })
    .eq('id', userId)
    .select('*')
    .single()

  if (error) throw error
  return data
}

export async function getProfilesByIds(userIds: string[]): Promise<Map<string, PublicProfile>> {
  const uniqueIds = [...new Set(userIds)]
  if (uniqueIds.length === 0) return new Map()

  const profiles = new Map<string, PublicProfile>()

  for (const chunk of chunkArray(uniqueIds)) {
    const { data, error } = await supabase
      .from('profiles')
      .select('id, display_name, avatar_url')
      .in('id', chunk)

    if (error) throw error

    for (const profile of data ?? []) {
      profiles.set(profile.id, profile)
    }
  }

  return profiles
}

type ReviewWithShopRow = Pick<
  Review,
  'id' | 'shop_id' | 'note' | 'selection' | 'atmosphere' | 'pricing' | 'staff' | 'created_at'
> & {
  shops: { name: string; is_archived: boolean } | { name: string; is_archived: boolean }[] | null
}

function shopNameFromRow(row: ReviewWithShopRow): string {
  const shop = row.shops
  if (!shop) return 'Unknown shop'
  if (Array.isArray(shop)) return shop[0]?.name ?? 'Unknown shop'
  return shop.name
}

export async function getUserReviews(userId: string): Promise<ProfileReview[]> {
  const { data, error } = await supabase
    .from('reviews')
    .select(
      'id, shop_id, note, selection, atmosphere, pricing, staff, created_at, shops!inner(name, is_archived)',
    )
    .eq('user_id', userId)
    .eq('is_removed', false)
    .eq('shops.is_archived', false)
    .order('created_at', { ascending: false })

  if (error) throw error

  return (data ?? []).map((row) => {
    const review = row as ReviewWithShopRow
    const overallScore = computeOverallScore([review])

    return {
      id: review.id,
      shop_id: review.shop_id,
      shop_name: shopNameFromRow(review),
      note: review.note,
      overall_score: overallScore ?? 0,
      created_at: review.created_at,
    }
  })
}
