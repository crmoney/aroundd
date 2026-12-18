import { googleMapsSearchUrl } from '../lib/googleMapsLink'

type OpenInGoogleMapsLinkProps = {
  name: string
  address?: string | null
  googlePlaceId?: string | null
  className?: string
}

export function OpenInGoogleMapsLink({
  name,
  address,
  googlePlaceId,
  className,
}: OpenInGoogleMapsLinkProps) {
  return (
    <a
      className={className}
      href={googleMapsSearchUrl({ name, address, googlePlaceId })}
      target="_blank"
      rel="noopener noreferrer"
    >
      Open in Google Maps
    </a>
  )
}
