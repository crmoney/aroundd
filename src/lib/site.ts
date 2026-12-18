export const SITE_NAME = 'aroundd'

export const DEFAULT_TITLE = 'aroundd — places and events in your town'

export const DEFAULT_DESCRIPTION =
  'aroundd is a local town hub for places and events, starting with Savannah, Charleston, and Hilton Head.'

export function getSiteUrl(): string {
  const fromEnv = import.meta.env.VITE_SITE_URL?.trim()
  if (fromEnv) {
    return fromEnv.replace(/\/+$/, '')
  }
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin
  }
  return ''
}

export function absoluteUrl(path = ''): string {
  const base = getSiteUrl()
  if (!path || path === '/') {
    return base ? `${base}/` : '/'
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
