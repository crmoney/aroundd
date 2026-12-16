/**
 * Google Places terms: we must not store or hotlink Places photo URLs or files.
 * shops.google_photo_url is a legacy column name — only our Supabase storage URLs belong there.
 */
export function isGooglePlacesPhotoUrl(url: string | null | undefined): boolean {
  if (!url?.trim()) return false
  return /googleapis\.com/i.test(url) || /googleusercontent\.com/i.test(url)
}

export function assertStorableCoverPhotoUrl(url: string | null | undefined): string | null {
  if (!url?.trim()) return null
  if (isGooglePlacesPhotoUrl(url)) {
    throw new Error('Google Places photos cannot be stored; upload a photo to Attyc storage instead.')
  }
  return url.trim()
}

/** Supabase public storage or site-relative paths — not Google Places media. */
export function isRealCoverPhotoUrl(url: string | null | undefined): boolean {
  if (!url?.trim()) return false
  if (isGooglePlacesPhotoUrl(url)) return false
  if (url.startsWith('/')) return true
  return url.includes('/storage/v1/object/public/')
}
