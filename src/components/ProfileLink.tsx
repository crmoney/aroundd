import { Link } from 'react-router-dom'
import { getDisplayName, type PublicProfile } from '../lib/profiles'

type ProfileLinkProps = {
  userId: string | null
  profile?: PublicProfile | null
  className?: string
}

export function ProfileLink({ userId, profile, className }: ProfileLinkProps) {
  if (!userId || !profile) {
    return <span className={className ?? 'profile-link-deleted'}>Former member</span>
  }

  return (
    <Link to={`/profile/${userId}`} className={className ?? 'profile-link'}>
      {getDisplayName(profile)}
    </Link>
  )
}
