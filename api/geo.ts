import type { VercelRequest, VercelResponse } from '@vercel/node'

export type GeoResponse = {
  city: string | null
  region: string | null
  country: string | null
  lat: number | null
  lon: number | null
}

function headerString(value: string | string[] | undefined): string | null {
  if (value == null) return null
  const raw = Array.isArray(value) ? value[0] : value
  const trimmed = raw?.trim()
  return trimmed || null
}

function decodeCity(value: string | null): string | null {
  if (!value) return null
  try {
    return decodeURIComponent(value.replace(/\+/g, ' ')).trim() || null
  } catch {
    return value.trim() || null
  }
}

function parseCoordinate(value: string | null): number | null {
  if (!value) return null
  const num = Number.parseFloat(value)
  return Number.isFinite(num) ? num : null
}

export default function handler(req: VercelRequest, res: VercelResponse): void {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET')
    res.status(405).json({ error: 'method_not_allowed' })
    return
  }

  const body: GeoResponse = {
    city: decodeCity(headerString(req.headers['x-vercel-ip-city'])),
    region: headerString(req.headers['x-vercel-ip-country-region']),
    country: headerString(req.headers['x-vercel-ip-country']),
    lat: parseCoordinate(headerString(req.headers['x-vercel-ip-latitude'])),
    lon: parseCoordinate(headerString(req.headers['x-vercel-ip-longitude'])),
  }

  res.setHeader('Cache-Control', 'private, no-store')
  res.status(200).json(body)
}
