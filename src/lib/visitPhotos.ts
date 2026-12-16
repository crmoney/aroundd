import { resizeImageForUpload } from './resizeImage'
import { supabase } from './supabase'

export const VISIT_PHOTOS_BUCKET = 'visit-photos'

const SIGNED_URL_EXPIRY_SECONDS = 3600

export function visitPhotoPath(userId: string, visitId: string): string {
  return `${userId}/${visitId}.jpg`
}

export async function uploadVisitPhoto(
  userId: string,
  visitId: string,
  file: File,
): Promise<string> {
  const resized = await resizeImageForUpload(file)
  const path = visitPhotoPath(userId, visitId)

  const { error } = await supabase.storage.from(VISIT_PHOTOS_BUCKET).upload(path, resized, {
    upsert: true,
    contentType: 'image/jpeg',
  })

  if (error) throw error
  return path
}

export async function getVisitPhotoSignedUrl(
  photoPath: string | null | undefined,
): Promise<string | null> {
  if (!photoPath?.trim()) return null

  const { data, error } = await supabase.storage
    .from(VISIT_PHOTOS_BUCKET)
    .createSignedUrl(photoPath, SIGNED_URL_EXPIRY_SECONDS)

  if (error) throw error
  return data?.signedUrl ?? null
}

export async function deleteVisitPhotoStorage(photoPath: string): Promise<void> {
  const { error } = await supabase.storage.from(VISIT_PHOTOS_BUCKET).remove([photoPath])
  if (error) throw error
}

const VISIT_PHOTOS_LIST_PAGE_SIZE = 100

export async function deleteAllVisitPhotosForUser(userId: string): Promise<void> {
  const bucket = supabase.storage.from(VISIT_PHOTOS_BUCKET)
  const paths: string[] = []
  let offset = 0

  while (true) {
    const { data, error } = await bucket.list(userId, {
      limit: VISIT_PHOTOS_LIST_PAGE_SIZE,
      offset,
    })

    if (error) throw error
    if (!data || data.length === 0) break

    for (const item of data) {
      if (item.id) {
        paths.push(`${userId}/${item.name}`)
      }
    }

    if (data.length < VISIT_PHOTOS_LIST_PAGE_SIZE) break
    offset += VISIT_PHOTOS_LIST_PAGE_SIZE
  }

  if (paths.length === 0) return

  const { error: removeError } = await bucket.remove(paths)
  if (removeError) throw removeError
}
