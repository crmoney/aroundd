import { buildShopLocalBusinessJsonLd, collectTagsForStructuredData, getShopPriceRange } from '../src/lib/shopStructuredData.ts'
import { computeOverallScore } from '../src/lib/reviewScores.ts'
import { createClient } from '@supabase/supabase-js'
import { readFileSync } from 'node:fs'

const shopId = process.argv[2] ?? '630d82e6-3d6b-4cbe-948b-3b2f2cd9dfdd'
const env = Object.fromEntries(
  readFileSync('.env', 'utf8')
    .split('\n')
    .filter((line) => line && !line.startsWith('#'))
    .map((line) => {
      const index = line.indexOf('=')
      return [line.slice(0, index), line.slice(index + 1)]
    }),
)
const sb = createClient(
  env.VITE_SUPABASE_URL.replace(/\/+$/, '').replace(/\/rest\/v1\/?$/, ''),
  env.VITE_SUPABASE_ANON_KEY,
)

function tagsFromRows(rows) {
  return rows.flatMap((row) => {
    const tag = row.tags
    if (!tag) return []
    if (Array.isArray(tag)) {
      return tag.map((item) => ({ id: item.id, label: item.label }))
    }
    return [{ id: tag.id, label: tag.label }]
  })
}

const shopRes = await sb.from('shops').select('*').eq('id', shopId).single()
if (shopRes.error || !shopRes.data) {
  throw new Error(shopRes.error?.message ?? 'Shop not found')
}

const [reviewsResult, shopTagsResult] = await Promise.all([
  sb.from('reviews').select('*').eq('shop_id', shopId).order('created_at', { ascending: false }),
  sb.from('shop_tags').select('tag_id, tags(id, label)').eq('shop_id', shopId),
])

const reviews = reviewsResult.data ?? []
const shopTags = tagsFromRows(shopTagsResult.data ?? [])
const reviewsData = {
  reviews: reviews.map((review) => ({
    ...review,
    tags: reviews.length === 1 ? shopTags : [],
    photo: null,
    author: null,
  })),
  shopTags,
  averages: reviews.length
    ? {
        selection: reviews.reduce((sum, review) => sum + review.selection, 0) / reviews.length,
        atmosphere:
          reviews.reduce((sum, review) => sum + review.atmosphere, 0) / reviews.length,
        pricing: reviews.reduce((sum, review) => sum + review.pricing, 0) / reviews.length,
        staff: reviews.reduce((sum, review) => sum + review.staff, 0) / reviews.length,
      }
    : null,
}

const collectedTags = collectTagsForStructuredData(reviewsData)
const jsonLd = buildShopLocalBusinessJsonLd(shopRes.data, reviewsData)

console.log('Shop:', shopRes.data.name)
console.log('Reviews:', reviews.length)
console.log('shopTags:', shopTags.map((tag) => tag.label).join(', ') || '(none)')
console.log('collectedTags:', collectedTags.map((tag) => tag.label).join(', ') || '(none)')
console.log('priceRange:', getShopPriceRange(collectedTags))
console.log('overall score:', computeOverallScore(reviews))
console.log(JSON.stringify(jsonLd, null, 2))
