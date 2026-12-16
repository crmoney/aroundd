const DEFAULT_SITE_URL = 'https://attyc.co'

export const SITE_NAME = 'Attyc'

export const DEFAULT_TITLE = 'Attyc — Indie bookstores, record shops & their events'

export const DEFAULT_OG_IMAGE = '/images/attyc-home-page.jpg'

export const DEFAULT_DESCRIPTION =
  'Find readings, signings, and book clubs at independent bookstores and record shops — mapped and reviewed by Attycans.'

export function getSiteUrl(): string {
  const fromEnv = import.meta.env.VITE_SITE_URL?.trim()
  if (fromEnv) {
    return fromEnv.replace(/\/+$/, '')
  }
  return DEFAULT_SITE_URL
}

export function absoluteUrl(path = ''): string {
  const base = getSiteUrl()
  if (!path || path === '/') {
    return `${base}/`
  }
  const normalizedPath = path.startsWith('/') ? path : `/${path}`
  return `${base}${normalizedPath}`
}

export function absoluteImageUrl(imagePath: string): string {
  if (imagePath.startsWith('http://') || imagePath.startsWith('https://')) {
    return imagePath
  }
  return absoluteUrl(imagePath)
}
