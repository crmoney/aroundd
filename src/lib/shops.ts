import type { InventoryFilter, NewShopInput, ReviewInput, Shop, Tag } from '../types/database'
import { type ImageUploadOptions, requestImageModeration } from './moderateImage'
import { resizeImageForUpload } from './resizeImage'
import {
  deleteReviewPhotoStorage,
  getReviewPhotoPublicUrl,
  uploadReviewPhoto,
} from './reviewPhotos'
import { attachReviewStatsToShops } from './shopReviewStats'
import { assertStorableCoverPhotoUrl } from './coverPhotoStorage'
import {
  buildIlikePattern,
  buildOrIlikeFilter,
  hasShopSearchTerms,
  parseShopSearchInput,
  sanitizeUserFilterText,
} from './postgrestFilter'
import { supabase } from './supabase'

const SHOP_PHOTOS_BUCKET = 'shop-photos'

export async function findShopByGooglePlaceId(
  googlePlaceId: string,
): Promise<Shop | null> {
  const { data, error } = await supabase
    .from('shops')
    .select('*')
    .eq('google_place_id', googlePlaceId)
    .limit(1)
    .maybeSingle()

  if (error) throw error
  return data
}

export async function getShopById(shopId: string): Promise<Shop | null> {
  const { data, error } = await supabase
    .from('shops')
    .select('*')
    .eq('id', shopId)
    .maybeSingle()

  if (error) throw error
  return data
}

export type ShopTagOption = Pick<Shop, 'id' | 'name' | 'city' | 'state'>

export async function searchShopsForTagging(query: string, limit = 10): Promise<ShopTagOption[]> {
  const parsed = parseShopSearchInput(query)
  if (!hasShopSearchTerms(parsed)) return []

  let builder = supabase
    .from('shops')
    .select('id, name, city, state')
    .eq('is_closed', false)
    .eq('is_archived', false)

  if (parsed.nameTerm && parsed.cityTerm) {
    builder = builder
      .ilike('name', buildIlikePattern(parsed.nameTerm))
      .ilike('city', buildIlikePattern(parsed.cityTerm))
  } else {
    const term = parsed.nameTerm || parsed.cityTerm || ''
    builder = builder.or(buildOrIlikeFilter(['name', 'city'], term))
  }

  const { data, error } = await builder.order('name').limit(limit)

  if (error) throw error
  return data ?? []
}

export async function createShop(input: NewShopInput): Promise<Shop> {
  const coverPhotoUrl = assertStorableCoverPhotoUrl(input.google_photo_url)

  const { data, error } = await supabase
    .from('shops')
    .insert({
      name: input.name,
      address: input.address,
      lat: input.lat,
      lng: input.lng,
      city: input.city,
      state: input.state,
      phone: input.phone,
      hours: input.hours,
      google_place_id: input.google_place_id,
      shop_type: input.shop_type,
      inventory: input.inventory,
      google_photo_url: coverPhotoUrl,
      created_by: input.created_by,
    })
    .select('*')
    .single()

  if (error) throw error
  return data
}

export type ShopListing = Shop & {
  overallScore: number | null
  reviewCount: number
}

export type MapBounds = {
  north: number
  south: number
  east: number
  west: number
}

export type ShopListingQueryFilters = {
  city?: string
  shopType?: Shop['shop_type']
  inventory?: InventoryFilter
  specialty?: string
  search?: string
}

export function shopMatchesSearchQuery(
  shop: ShopListing,
  query: string,
): boolean {
  const parsed = parseShopSearchInput(query)
  if (!hasShopSearchTerms(parsed)) return true

  if (parsed.nameTerm && parsed.cityTerm) {
    const name = shop.name.toLowerCase()
    const city = shop.city?.toLowerCase() ?? ''
    return (
      name.includes(parsed.nameTerm.toLowerCase()) &&
      city.includes(parsed.cityTerm.toLowerCase())
    )
  }

  const term = (parsed.nameTerm || parsed.cityTerm || '').toLowerCase()

  return (
    shop.name.toLowerCase().includes(term) ||
    (shop.city?.toLowerCase().includes(term) ?? false) ||
    (shop.state?.toLowerCase().includes(term) ?? false) ||
    (shop.specialties?.some((specialty) => specialty.toLowerCase().includes(term)) ?? false)
  )
}

async function searchShopsBySpecialty(
  term: string,
  filters: ShopListingQueryFilters,
): Promise<Shop[]> {
  const normalizedTerm = term.toLowerCase()

  if (filters.specialty) {
    if (!filters.specialty.toLowerCase().includes(normalizedTerm)) {
      return []
    }

    const result = await buildOpenShopsQuery(filters).order('name')
    if (result.error) throw result.error
    return (result.data ?? []) as Shop[]
  }

  const options = await getShopSpecialtyOptions()
  const matchingSpecialties = options.filter((specialty) =>
    specialty.toLowerCase().includes(normalizedTerm),
  )

  if (matchingSpecialties.length === 0) return []

  const shopsById = new Map<string, Shop>()

  for (const specialty of matchingSpecialties) {
    const result = await buildOpenShopsQuery({
      ...filters,
      specialty,
    }).order('name')

    if (result.error) throw result.error

    for (const shop of result.data ?? []) {
      shopsById.set(shop.id, shop as Shop)
    }
  }

  return Array.from(shopsById.values())
}

function applyOpenShopFilters<T extends { eq: Function; in: Function; contains: Function }>(
  query: T,
  filters: ShopListingQueryFilters,
): T {
  let nextQuery = query
    .eq('is_closed', false)
    .eq('is_archived', false)
    .not('lat', 'is', null)
    .not('lng', 'is', null)

  if (filters.city) {
    nextQuery = nextQuery.eq('city', filters.city)
  }

  if (filters.shopType) {
    nextQuery = nextQuery.eq('shop_type', filters.shopType)
  }

  if (filters.inventory === 'new') {
    nextQuery = nextQuery.in('inventory', ['new', 'new_used'])
  } else if (filters.inventory === 'used') {
    nextQuery = nextQuery.in('inventory', ['used', 'new_used'])
  }

  if (filters.specialty) {
    nextQuery = nextQuery.contains('specialties', [filters.specialty])
  }

  return nextQuery as T
}

function buildOpenShopsQuery(filters: ShopListingQueryFilters = {}) {
  return applyOpenShopFilters(
    supabase.from('shops').select('*'),
    filters,
  )
}

function buildOpenShopsCountQuery(filters: ShopListingQueryFilters = {}) {
  return applyOpenShopFilters(
    supabase.from('shops').select('*', { count: 'exact', head: true }),
    filters,
  )
}

export async function getShopSpecialtyOptions(): Promise<string[]> {
  const { data, error } = await supabase
    .from('shops')
    .select('specialties')
    .eq('is_closed', false)
    .eq('is_archived', false)

  if (error) throw error

  const seen = new Set<string>()
  for (const row of data ?? []) {
    for (const specialty of row.specialties ?? []) {
      const trimmed = specialty.trim()
      if (trimmed) seen.add(trimmed)
    }
  }

  return [...seen].sort((a, b) => a.localeCompare(b))
}

export type ShopSearchSuggestionSpecialty = {
  name: string
  count: number
}

export type ShopSearchSuggestionCity = {
  name: string
  count: number
}

export type ShopSearchSuggestions = {
  specialties: ShopSearchSuggestionSpecialty[]
  cities: ShopSearchSuggestionCity[]
  shops: ShopTagOption[]
}

export async function getShopSearchSuggestions(
  query: string,
  filters: ShopListingQueryFilters = {},
): Promise<ShopSearchSuggestions> {
  const term = sanitizeUserFilterText(query)
  if (term.length < 2) {
    return { specialties: [], cities: [], shops: [] }
  }

  const normalizedTerm = term.toLowerCase()
  const pattern = buildIlikePattern(term)

  const [specialtyOptions, shopMatches, cityRowsResult] = await Promise.all([
    getShopSpecialtyOptions(),
    searchShopsForTagging(term, 5),
    buildOpenShopsQuery(filters).ilike('city', pattern).select('city'),
  ])

  if (cityRowsResult.error) throw cityRowsResult.error

  const matchingSpecialties = specialtyOptions.filter((specialty) =>
    specialty.toLowerCase().includes(normalizedTerm),
  )

  const specialtyCounts = await Promise.all(
    matchingSpecialties.slice(0, 5).map(async (name) => {
      const result = await buildOpenShopsCountQuery({ ...filters, specialty: name })
      if (result.error) throw result.error
      return { name, count: result.count ?? 0 }
    }),
  )

  const cityCounts = new Map<string, number>()
  for (const row of cityRowsResult.data ?? []) {
    const city = row.city?.trim()
    if (!city) continue
    cityCounts.set(city, (cityCounts.get(city) ?? 0) + 1)
  }

  const cities = [...cityCounts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 5)
    .map(([name, count]) => ({ name, count }))

  return {
    specialties: specialtyCounts.filter((item) => item.count > 0),
    cities,
    shops: shopMatches,
  }
}

export async function fetchShopListingsForQuery(
  filters: ShopListingQueryFilters = {},
  searchText = '',
): Promise<ShopListing[]> {
  const term = searchText.trim()
  if (term) {
    return searchShopListingsByText(term, filters)
  }
  return getFilteredShopListings(filters)
}

export async function searchShopListingsByText(
  query: string,
  filters: ShopListingQueryFilters = {},
): Promise<ShopListing[]> {
  const parsed = parseShopSearchInput(query)
  if (!hasShopSearchTerms(parsed)) return []

  const specialtyTerm = parsed.nameTerm || parsed.cityTerm || ''
  const shopsById = new Map<string, Shop>()

  if (parsed.nameTerm && parsed.cityTerm) {
    const combinedResult = await buildOpenShopsQuery(filters)
      .ilike('name', buildIlikePattern(parsed.nameTerm))
      .ilike('city', buildIlikePattern(parsed.cityTerm))
      .order('name')

    if (combinedResult.error) throw combinedResult.error
    for (const shop of combinedResult.data ?? []) {
      shopsById.set(shop.id, shop as Shop)
    }
  } else {
    const term = parsed.nameTerm || parsed.cityTerm || ''
    const pattern = buildIlikePattern(term)

    const [nameResult, cityResult] = await Promise.all([
      buildOpenShopsQuery(filters).ilike('name', pattern).order('name'),
      buildOpenShopsQuery(filters).ilike('city', pattern).order('name'),
    ])

    if (!nameResult.error) {
      for (const shop of nameResult.data ?? []) {
        shopsById.set(shop.id, shop as Shop)
      }
    }

    if (!cityResult.error) {
      for (const shop of cityResult.data ?? []) {
        shopsById.set(shop.id, shop as Shop)
      }
    }

    if (shopsById.size === 0) {
      const error = nameResult.error ?? cityResult.error
      if (error) throw error
    }
  }

  const specialtyShops = await searchShopsBySpecialty(specialtyTerm, filters)

  for (const shop of specialtyShops) {
    shopsById.set(shop.id, shop)
  }

  if (shopsById.size === 0) {
    return []
  }

  const shops = Array.from(shopsById.values()).sort((a, b) => a.name.localeCompare(b.name))
  return attachReviewStatsToShops(shops)
}

export async function getTopRatedShops(limit = 6): Promise<ShopListing[]> {
  const listings = await getShopListings()

  return listings
    .filter((shop) => shop.reviewCount > 0 && shop.overallScore != null)
    .sort((a, b) => (b.overallScore ?? 0) - (a.overallScore ?? 0))
    .slice(0, limit)
}

export async function getShopListings(): Promise<ShopListing[]> {
  const shopsResult = await supabase
    .from('shops')
    .select('*')
    .eq('is_closed', false)
    .eq('is_archived', false)
    .order('name')

  if (shopsResult.error) throw shopsResult.error

  return attachReviewStatsToShops((shopsResult.data ?? []) as Shop[])
}

export async function getFilteredShopListings(
  filters: ShopListingQueryFilters = {},
): Promise<ShopListing[]> {
  const shopsResult = await buildOpenShopsQuery(filters).order('name')
  if (shopsResult.error) throw shopsResult.error

  const shops = (shopsResult.data ?? []) as Shop[]
  if (shops.length === 0) return []

  return attachReviewStatsToShops(shops)
}

export async function getShopListingsInBounds(
  bounds: MapBounds,
  filters: ShopListingQueryFilters = {},
): Promise<ShopListing[]> {
  const shopsResult = await buildOpenShopsQuery(filters)
    .gte('lat', bounds.south)
    .lte('lat', bounds.north)
    .gte('lng', bounds.west)
    .lte('lng', bounds.east)
    .order('name')

  if (shopsResult.error) throw shopsResult.error

  const shops = (shopsResult.data ?? []) as Shop[]
  if (shops.length === 0) return []

  return attachReviewStatsToShops(shops)
}

export async function getTagsForShopType(shopType: Shop['shop_type']): Promise<Tag[]> {
  const shopTypes =
    shopType === 'books_records'
      ? (['bookstore', 'record_store'] as const)
      : ([shopType] as const)

  const { data, error } = await supabase
    .from('tags')
    .select('id, label, shop_type')
    .in('shop_type', shopTypes)

  if (error) throw error

  const seenLabels = new Set<string>()
  const tags: Tag[] = []

  for (const tag of data ?? []) {
    const labelKey = tag.label.toLowerCase()
    if (seenLabels.has(labelKey)) continue
    seenLabels.add(labelKey)
    tags.push(tag)
  }

  return tags.sort((a, b) => a.label.localeCompare(b.label))
}

async function addShopTags(shopId: string, tagIds: string[]): Promise<void> {
  if (tagIds.length === 0) return

  const { data: existing, error: fetchError } = await supabase
    .from('shop_tags')
    .select('tag_id')
    .eq('shop_id', shopId)
    .in('tag_id', tagIds)

  if (fetchError) {
    throw new Error(`Tag lookup failed: ${fetchError.message}`)
  }

  const existingIds = new Set((existing ?? []).map((row) => row.tag_id))
  const newTagIds = tagIds.filter((tagId) => !existingIds.has(tagId))
  if (newTagIds.length === 0) return

  const { error: tagError } = await supabase.from('shop_tags').insert(
    newTagIds.map((tagId) => ({
      shop_id: shopId,
      tag_id: tagId,
    })),
  )

  if (tagError) {
    throw new Error(`Tag insert failed: ${tagError.message}`)
  }
}

async function clearReviewPhoto(
  reviewId: string,
  userId: string,
  existingPhotoPath: string | null,
): Promise<void> {
  const { error } = await supabase
    .from('reviews')
    .update({ photo_path: null })
    .eq('id', reviewId)
    .eq('user_id', userId)

  if (error) {
    throw new Error(`Photo removal failed: ${error.message}`)
  }

  if (existingPhotoPath) {
    try {
      await deleteReviewPhotoStorage(existingPhotoPath)
    } catch {
      // Storage cleanup is best-effort; the review no longer references the file.
    }
  }
}

async function saveReviewPhoto(
  reviewId: string,
  userId: string,
  photoFile: File,
  existingPhotoPath: string | null,
  onImageFlagged?: () => void,
): Promise<void> {
  let photoPath: string
  try {
    photoPath = await uploadReviewPhoto(userId, photoFile)
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Photo upload failed'
    throw new Error(`Photo upload failed: ${message}`)
  }

  const { error: photoError } = await supabase
    .from('reviews')
    .update({ photo_path: photoPath })
    .eq('id', reviewId)
    .eq('user_id', userId)

  if (photoError) {
    throw new Error(`Photo record update failed: ${photoError.message}`)
  }

  if (existingPhotoPath && existingPhotoPath !== photoPath) {
    try {
      await deleteReviewPhotoStorage(existingPhotoPath)
    } catch {
      // Best-effort cleanup of the replaced file.
    }
  }

  const photoUrl = getReviewPhotoPublicUrl(photoPath)
  if (photoUrl) {
    requestImageModeration(
      {
        imageUrl: photoUrl,
        sourceType: 'review_photo',
        sourceId: reviewId,
        uploadedBy: userId,
      },
      onImageFlagged,
    )
  }
}

export async function submitReview(
  shopId: string,
  userId: string,
  input: ReviewInput,
  options?: ImageUploadOptions,
): Promise<void> {
  const { data, error: reviewError } = await supabase
    .from('reviews')
    .insert({
      shop_id: shopId,
      user_id: userId,
      selection: input.selection,
      atmosphere: input.atmosphere,
      pricing: input.pricing,
      staff: input.staff,
      note: input.note.trim() || null,
    })
    .select('id')
    .single()

  if (reviewError) {
    throw new Error(`Review insert failed: ${reviewError.message}`)
  }

  await addShopTags(shopId, input.tagIds)

  if (input.removePhoto) {
    await clearReviewPhoto(data.id, userId, null)
  } else if (input.photoFile) {
    await saveReviewPhoto(data.id, userId, input.photoFile, null, options?.onImageFlagged)
  }
}

export async function updateReview(
  reviewId: string,
  shopId: string,
  userId: string,
  input: ReviewInput,
  existingPhotoPath: string | null,
  options?: ImageUploadOptions,
): Promise<void> {
  const { data, error: reviewError } = await supabase
    .from('reviews')
    .update({
      selection: input.selection,
      atmosphere: input.atmosphere,
      pricing: input.pricing,
      staff: input.staff,
      note: input.note.trim() || null,
    })
    .eq('id', reviewId)
    .eq('user_id', userId)
    .select('id')
    .single()

  if (reviewError) {
    throw new Error(`Review update failed: ${reviewError.message}`)
  }

  if (!data) {
    throw new Error('Review not found or you do not have permission to edit it')
  }

  await addShopTags(shopId, input.tagIds)

  if (input.removePhoto) {
    await clearReviewPhoto(reviewId, userId, existingPhotoPath)
  } else if (input.photoFile) {
    await saveReviewPhoto(
      reviewId,
      userId,
      input.photoFile,
      existingPhotoPath,
      options?.onImageFlagged,
    )
  }
}

export async function uploadManualShopPhoto(file: File): Promise<string> {
  const resized = await resizeImageForUpload(file)
  const path = `manual/${crypto.randomUUID()}.jpg`

  const { error } = await supabase.storage
    .from(SHOP_PHOTOS_BUCKET)
    .upload(path, resized, { upsert: false, contentType: 'image/jpeg' })

  if (error) throw error

  const { data } = supabase.storage.from(SHOP_PHOTOS_BUCKET).getPublicUrl(path)
  return data.publicUrl
}
