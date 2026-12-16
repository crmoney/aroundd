import { useEffect, useState } from 'react'
import { getVisitPhotoSignedUrl } from '../lib/visitPhotos'

type VisitPhotoThumbnailProps = {
  photoPath: string | null | undefined
  alt: string
  className?: string
}

export function VisitPhotoThumbnail({ photoPath, alt, className }: VisitPhotoThumbnailProps) {
  const [url, setUrl] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false

    if (!photoPath?.trim()) {
      setUrl(null)
      return
    }

    getVisitPhotoSignedUrl(photoPath)
      .then((signedUrl) => {
        if (!cancelled) setUrl(signedUrl)
      })
      .catch(() => {
        if (!cancelled) setUrl(null)
      })

    return () => {
      cancelled = true
    }
  }, [photoPath])

  if (!url) return null

  return <img src={url} alt={alt} className={className} loading="lazy" />
}
