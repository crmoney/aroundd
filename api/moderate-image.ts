import { createClient } from '@supabase/supabase-js'
import type { VercelRequest, VercelResponse } from '@vercel/node'

type SourceType = 'shop_photo' | 'review_photo' | 'feed_post_photo' | 'avatar'

type Likelihood =
  | 'UNKNOWN'
  | 'VERY_UNLIKELY'
  | 'UNLIKELY'
  | 'POSSIBLE'
  | 'LIKELY'
  | 'VERY_LIKELY'

type SafeSearchAnnotation = {
  adult?: Likelihood
  violence?: Likelihood
  racy?: Likelihood
  medical?: Likelihood
  spoof?: Likelihood
}

type VisionAnnotateResponse = {
  responses?: Array<{
    safeSearchAnnotation?: SafeSearchAnnotation
    error?: { message?: string }
  }>
  error?: { message?: string }
}

type ModerateImageRequest = {
  imageUrl?: string
  sourceType?: SourceType
  sourceId?: string
  uploadedBy?: string
}

const SOURCE_TYPES = new Set<SourceType>([
  'shop_photo',
  'review_photo',
  'feed_post_photo',
  'avatar',
])
const FLAGGED_LIKELIHOODS = new Set<Likelihood>(['LIKELY', 'VERY_LIKELY'])

function normalizeSupabaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, '').replace(/\/rest\/v1\/?$/, '')
}

function getSupabaseUrl(): string | undefined {
  return process.env.VITE_SUPABASE_URL?.trim() || process.env.SUPABASE_URL?.trim()
}

function parseRequestBody(req: VercelRequest): ModerateImageRequest | null {
  if (!req.body) return null
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body) as ModerateImageRequest
    } catch {
      return null
    }
  }
  if (typeof req.body === 'object') {
    return req.body as ModerateImageRequest
  }
  return null
}

function isValidRequest(body: ModerateImageRequest | null): body is Required<ModerateImageRequest> {
  if (!body) return false
  if (typeof body.imageUrl !== 'string' || !body.imageUrl.trim()) return false
  if (typeof body.sourceId !== 'string' || !body.sourceId.trim()) return false
  if (typeof body.uploadedBy !== 'string' || !body.uploadedBy.trim()) return false
  if (!body.sourceType || !SOURCE_TYPES.has(body.sourceType)) return false
  return true
}

function isFlagged(annotation: SafeSearchAnnotation | undefined): boolean {
  if (!annotation) return false

  return [annotation.adult, annotation.violence, annotation.racy].some(
    (rating) => rating != null && FLAGGED_LIKELIHOODS.has(rating),
  )
}

async function detectSafeSearch(imageUrl: string): Promise<VisionAnnotateResponse> {
  const apiKey = process.env.GOOGLE_VISION_API_KEY?.trim()
  if (!apiKey) {
    throw new Error('Missing GOOGLE_VISION_API_KEY')
  }

  const response = await fetch(
    `https://vision.googleapis.com/v1/images:annotate?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        requests: [
          {
            image: { source: { imageUri: imageUrl.trim() } },
            features: [{ type: 'SAFE_SEARCH_DETECTION' }],
          },
        ],
      }),
    },
  )

  const payload = (await response.json()) as VisionAnnotateResponse

  if (!response.ok) {
    const message = payload.error?.message ?? `Vision API request failed (${response.status})`
    throw new Error(message)
  }

  const responseError = payload.responses?.[0]?.error?.message
  if (responseError) {
    throw new Error(responseError)
  }

  return payload
}

async function insertFlaggedImage(params: {
  imageUrl: string
  sourceType: SourceType
  sourceId: string
  uploadedBy: string
  safeSearchResult: VisionAnnotateResponse
}): Promise<void> {
  const supabaseUrl = getSupabaseUrl()
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()

  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error('Missing Supabase service role configuration')
  }

  const supabase = createClient(normalizeSupabaseUrl(supabaseUrl), serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  const { error } = await supabase.from('flagged_images').insert({
    image_url: params.imageUrl.trim(),
    source_type: params.sourceType,
    source_id: params.sourceId.trim(),
    uploaded_by: params.uploadedBy.trim(),
    safe_search_result: params.safeSearchResult,
    status: 'pending',
  })

  if (error) {
    throw error
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const body = parseRequestBody(req)
  if (!isValidRequest(body)) {
    return res.status(400).json({ error: 'Invalid request body' })
  }

  try {
    const visionResult = await detectSafeSearch(body.imageUrl)
    const flagged = isFlagged(visionResult.responses?.[0]?.safeSearchAnnotation)

    if (flagged) {
      try {
        await insertFlaggedImage({
          imageUrl: body.imageUrl,
          sourceType: body.sourceType,
          sourceId: body.sourceId,
          uploadedBy: body.uploadedBy,
          safeSearchResult: visionResult,
        })
      } catch (insertError) {
        console.error('Failed to insert flagged image record:', insertError)
      }
    }

    return res.status(200).json({ flagged })
  } catch (error) {
    console.error('Image moderation check failed:', error)
    return res.status(200).json({ flagged: false, error: 'moderation check failed' })
  }
}
