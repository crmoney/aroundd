import { PHOTO_MODERATION_PENDING_MESSAGE } from '../lib/moderateImage'

type PhotoModerationNoticeProps = {
  message?: string | null
}

export function PhotoModerationNotice({ message }: PhotoModerationNoticeProps) {
  if (!message) return null

  return <p className="form-help photo-moderation-notice">{message}</p>
}

export { PHOTO_MODERATION_PENDING_MESSAGE }
