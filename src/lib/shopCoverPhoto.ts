import type { ShopType } from '../types/database'
import { isGooglePlacesPhotoUrl, isRealCoverPhotoUrl } from './coverPhotoStorage'

export const DEFAULT_BOOKSTORE_COVER_URL = '/images/attyc-bookstore.jpg'

export type ShopCoverPhoto = {
  url: string | null
  credit: string | null
}

type ShopPhotoFields = {
  shop_type: ShopType
  google_photo_url: string | null
  photo_credit?: string | null
}

export function defaultCoverForShopType(shopType: ShopType): string | null {
  if (shopType === 'bookstore' || shopType === 'books_records') {
    return DEFAULT_BOOKSTORE_COVER_URL
  }
  return null
}

export function isRecordStoreCoverType(shopType: ShopType): boolean {
  return shopType === 'record_store'
}

/** Cover priority: (1) shop photo, (2) latest review photo, (3) default bookstore image or illustration. */
export function resolveShopCoverPhoto(
  shop: ShopPhotoFields,
  latestReviewPhotoUrl: string | null,
): ShopCoverPhoto {
  if (shop.google_photo_url && !isGooglePlacesPhotoUrl(shop.google_photo_url)) {
    return {
      url: shop.google_photo_url,
      credit: shop.photo_credit?.trim() || null,
    }
  }

  if (latestReviewPhotoUrl) {
    return { url: latestReviewPhotoUrl, credit: null }
  }

  const defaultUrl = defaultCoverForShopType(shop.shop_type)
  if (defaultUrl) {
    return { url: defaultUrl, credit: null }
  }

  return { url: null, credit: null }
}

export function shopHasRealCoverPhoto(
  shop: ShopPhotoFields,
  latestReviewPhotoUrl: string | null,
): boolean {
  if (isRealCoverPhotoUrl(shop.google_photo_url)) return true
  return isRealCoverPhotoUrl(latestReviewPhotoUrl)
}
