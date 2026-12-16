import { useCallback, useEffect, useState } from 'react'
import {
  consumePhotoModerationPending,
  PHOTO_MODERATION_PENDING_MESSAGE,
} from '../lib/moderateImage'

export function usePhotoModerationNotice() {
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    if (consumePhotoModerationPending()) {
      setNotice(PHOTO_MODERATION_PENDING_MESSAGE)
    }
  }, [])

  const onImageFlagged = useCallback(() => {
    setNotice(PHOTO_MODERATION_PENDING_MESSAGE)
  }, [])

  return { notice, onImageFlagged }
}
