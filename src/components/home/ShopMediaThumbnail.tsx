import { useEffect, useState } from 'react'
import type { ShopType } from '../../types/database'
import { defaultCoverForShopType, isRecordStoreCoverType } from '../../lib/shopCoverPhoto'
import { BookshelfIllustration } from '../illustrations/BookshelfIllustration'
import { RecordCrateIllustration } from '../illustrations/RecordCrateIllustration'

type ShopMediaThumbnailProps = {
  shopType: ShopType
  photoUrl: string | null
  alt?: string
  className?: string
}

function ShopCoverFallback({
  shopType,
  alt,
  className,
}: {
  shopType: ShopType
  alt: string
  className?: string
}) {
  const defaultImage = defaultCoverForShopType(shopType)
  if (defaultImage) {
    return <img src={defaultImage} alt={alt} className={className} loading="lazy" />
  }

  if (isRecordStoreCoverType(shopType)) {
    return <RecordCrateIllustration className={className} />
  }

  return <BookshelfIllustration className={className} />
}

export function ShopMediaThumbnail({
  shopType,
  photoUrl,
  alt = '',
  className,
}: ShopMediaThumbnailProps) {
  const [loadFailed, setLoadFailed] = useState(false)

  useEffect(() => {
    setLoadFailed(false)
  }, [photoUrl])

  const showRemotePhoto = Boolean(photoUrl) && !loadFailed

  if (showRemotePhoto) {
    return (
      <img
        src={photoUrl!}
        alt={alt}
        className={className}
        loading="lazy"
        onError={() => setLoadFailed(true)}
      />
    )
  }

  return <ShopCoverFallback shopType={shopType} alt={alt} className={className} />
}
