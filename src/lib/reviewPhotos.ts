import { resizeImageForUpload } from './resizeImage'
import { supabase } from './supabase'

export const REVIEW_PHOTOS_BUCKET = 'review-photos'

export function getReviewPhotoPublicUrl(photoPath: string | null | undefined): string | null {
  if (!photoPath?.trim()) return null

  const { data } = supabase.storage.from(REVIEW_PHOTOS_BUCKET).getPublicUrl(photoPath)
  return data.publicUrl
}

export async function deleteReviewPhotoStorage(photoPath: string): Promise<void> {
  const { error } = await supabase.storage.from(REVIEW_PHOTOS_BUCKET).remove([photoPath])
  if (error) throw error
}

export async function uploadReviewPhoto(userId: string, file: File): Promise<string> {
  const resized = await resizeImageForUpload(file)
  const path = `${userId}/${crypto.randomUUID()}.jpg`

  const { error } = await supabase.storage
    .from(REVIEW_PHOTOS_BUCKET)
    .upload(path, resized, {
      upsert: false,
      contentType: 'image/jpeg',
    })

  if (error) throw error
  return path
}
