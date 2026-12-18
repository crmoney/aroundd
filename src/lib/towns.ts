export const TOWNS = [
  {
    slug: 'savannah-ga',
    name: 'Savannah',
    state: 'GA',
    label: 'Savannah, GA',
    hero: '/savannah-hero.jpg',
    stateNames: ['GA', 'Georgia'],
    cityNames: ['savannah'],
  },
  {
    slug: 'charleston-sc',
    name: 'Charleston',
    state: 'SC',
    label: 'Charleston, SC',
    hero: '/charleston-hero.jpg',
    stateNames: ['SC', 'South Carolina'],
    cityNames: ['charleston'],
  },
  {
    slug: 'hilton-head-sc',
    name: 'Hilton Head',
    state: 'SC',
    label: 'Hilton Head, SC',
    hero: '/hiltonhead-hero.jpg',
    stateNames: ['SC', 'South Carolina'],
    cityNames: ['hilton head', 'hilton head island'],
  },
] as const

export type Town = (typeof TOWNS)[number]
export type TownSlug = Town['slug']

export function getTownBySlug(slug: string | undefined): Town | null {
  if (!slug) return null
  return TOWNS.find((town) => town.slug === slug) ?? null
}

function normalizeCity(city: string): string {
  return city.trim().toLowerCase().replace(/\./g, '')
}

export function cityMatchesTown(city: string | null | undefined, town: Town): boolean {
  if (!city) return false
  return town.cityNames.some((name) => normalizeCity(city) === name)
}

export function townForPlace(place: {
  city: string | null
  state: string | null
}): Town | null {
  const state = place.state?.trim().toLowerCase()
  if (!state) return null
  return (
    TOWNS.find(
      (town) =>
        town.stateNames.some((name) => name.toLowerCase() === state) &&
        cityMatchesTown(place.city, town),
    ) ?? null
  )
}
