export type ModerateImageSourceType =
  | 'shop_photo'
  | 'review_photo'
  | 'feed_post_photo'
  | 'avatar'

export const PHOTO_MODERATION_PENDING_MESSAGE =
  'Your photo is pending a quick review and may take a moment to appear to others.'

const PHOTO_MODERATION_PENDING_KEY = 'attyc_photo_moderation_pending'

export type ImageUploadOptions = {
  onImageFlagged?: () => void
}

export function markPhotoModerationPending(): void {
  sessionStorage.setItem(PHOTO_MODERATION_PENDING_KEY, '1')
}

export function consumePhotoModerationPending(): boolean {
  const value = sessionStorage.getItem(PHOTO_MODERATION_PENDING_KEY)
  if (value) {
    sessionStorage.removeItem(PHOTO_MODERATION_PENDING_KEY)
    return true
  }
  return false
}

export function notifyPhotoModerationFlagged(onImageFlagged?: () => void): void {
  markPhotoModerationPending()
  onImageFlagged?.()
}

type ModerateImageParams = {
  imageUrl: string
  sourceType: ModerateImageSourceType
  sourceId: string
  uploadedBy: string
}

export function requestImageModeration(
  params: ModerateImageParams,
  onImageFlagged?: () => void,
): void {
  void fetch('/api/moderate-image', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      imageUrl: params.imageUrl,
      sourceType: params.sourceType,
      sourceId: params.sourceId,
      uploadedBy: params.uploadedBy,
    }),
  })
    .then(async (response) => {
      if (!response.ok) return
      const data = (await response.json()) as { flagged?: boolean }
      if (data.flagged) {
        notifyPhotoModerationFlagged(onImageFlagged)
      }
    })
    .catch(() => {})
}
