import { getReviewPhotoPublicUrl } from './reviewPhotos'
import { type RatingAverages } from './reviewScores'
import { supabase } from './supabase'
import type { ShopReviewStats } from '../types/database'
import type { ShopListing } from './shops'
import type { Shop } from '../types/database'

let statsCache: Map<string, ShopReviewStats> | null = null
let statsCachePromise: Promise<Map<string, ShopReviewStats>> | null = null

export async function fetchShopReviewStatsMap(): Promise<Map<string, ShopReviewStats>> {
  if (statsCache) return statsCache

  if (!statsCachePromise) {
    statsCachePromise = (async () => {
      const { data, error } = await supabase.from('shop_review_stats').select('*')
      if (error) throw error

      const map = new Map<string, ShopReviewStats>()
      for (const row of data ?? []) {
        map.set(row.shop_id, row as ShopReviewStats)
      }

      statsCache = map
      return map
    })()
  }

  try {
    return await statsCachePromise
  } finally {
    statsCachePromise = null
  }
}

export function statsToRatingAverages(stats: ShopReviewStats): RatingAverages {
  return {
    selection: stats.avg_selection,
    atmosphere: stats.avg_atmosphere,
    pricing: stats.avg_pricing,
    staff: stats.avg_staff,
  }
}

export function applyReviewStatsToListing(shop: Shop, stats?: ShopReviewStats): ShopListing {
  if (!stats || stats.review_count === 0) {
    return { ...shop, reviewCount: 0, overallScore: null }
  }

  return {
    ...shop,
    reviewCount: stats.review_count,
    overallScore: stats.overall_avg,
  }
}

export async function attachReviewStatsToShops(shops: Shop[]): Promise<ShopListing[]> {
  try {
    const statsMap = await fetchShopReviewStatsMap()
    return shops.map((shop) => applyReviewStatsToListing(shop, statsMap.get(shop.id)))
  } catch {
    return shops.map((shop) => ({ ...shop, reviewCount: 0, overallScore: null }))
  }
}

export function latestReviewPhotoUrlFromStats(stats?: ShopReviewStats): string | null {
  if (!stats?.latest_photo_path) return null
  return getReviewPhotoPublicUrl(stats.latest_photo_path)
}

export async function getLatestReviewPhotoUrlsByShopIds(
  shopIds: string[],
): Promise<Map<string, string>> {
  const urlsByShopId = new Map<string, string>()
  if (shopIds.length === 0) return urlsByShopId

  try {
    const statsMap = await fetchShopReviewStatsMap()
    for (const shopId of shopIds) {
      const url = latestReviewPhotoUrlFromStats(statsMap.get(shopId))
      if (url) urlsByShopId.set(shopId, url)
    }
  } catch {
    // Omit review photos when stats are unavailable.
  }

  return urlsByShopId
}
