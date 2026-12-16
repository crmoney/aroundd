import { importLibrary, setOptions } from '@googlemaps/js-api-loader'

let loadPromise: Promise<typeof google.maps> | null = null
let optionsSet = false

function getApiKey(): string {
  const key = import.meta.env.VITE_GOOGLE_PLACES_API_KEY
  if (!key) {
    throw new Error('Missing VITE_GOOGLE_PLACES_API_KEY')
  }
  return key
}

function isGoogleMapsReady(mapsApi: typeof google.maps | undefined): mapsApi is typeof google.maps {
  return typeof mapsApi?.Map === 'function'
}

export function loadGoogleMaps(): Promise<typeof google.maps> {
  if (typeof window !== 'undefined' && isGoogleMapsReady(window.google?.maps)) {
    return Promise.resolve(window.google.maps)
  }

  if (!loadPromise) {
    if (!optionsSet) {
      setOptions({ key: getApiKey(), v: 'weekly' })
      optionsSet = true
    }

    loadPromise = importLibrary('maps').then(() => {
      if (!isGoogleMapsReady(window.google?.maps)) {
        throw new Error('Google Maps SDK loaded but Map constructor is unavailable')
      }
      return window.google.maps
    })
  }

  return loadPromise
}
