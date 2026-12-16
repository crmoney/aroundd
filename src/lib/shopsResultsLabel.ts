import type { ResultsScope } from '../hooks/useShopsResults'
import { getLocationShortName } from './shopMapUtils'

type BuildResultsLabelParams = {
  displayCount: number
  globalCount: number
  scope: ResultsScope
  specialtyFilter?: string
  cityFilter?: string
  locationSearch?: { label: string; shortName?: string } | null
}

export type ShopsResultsLabel = {
  primary: string
  showSearchEverywhere: boolean
}

function formatShopCount(count: number): string {
  return `${count} shop${count === 1 ? '' : 's'}`
}

export function buildAreaEmptyMessage({
  specialtyFilter,
  placeName,
}: {
  specialtyFilter?: string
  placeName?: string
}): string {
  if (specialtyFilter && placeName) {
    return `No ${specialtyFilter} shops near ${placeName} yet`
  }

  if (specialtyFilter) {
    return `No ${specialtyFilter} shops in this map area yet`
  }

  if (placeName) {
    return `No shops near ${placeName} yet`
  }

  return 'No shops in this map area yet'
}

export function buildShopsResultsLabel({
  displayCount,
  globalCount,
  scope,
  specialtyFilter,
  cityFilter,
  locationSearch,
}: BuildResultsLabelParams): ShopsResultsLabel {
  const showSearchEverywhere = scope !== 'everywhere' && globalCount > displayCount

  if (scope === 'everywhere') {
    if (specialtyFilter) {
      return {
        primary: `${displayCount} ${specialtyFilter} shop${displayCount === 1 ? '' : 's'}`,
        showSearchEverywhere: false,
      }
    }

    if (cityFilter) {
      return {
        primary: `${formatShopCount(displayCount)} in ${cityFilter}`,
        showSearchEverywhere: false,
      }
    }

    return {
      primary: formatShopCount(displayCount),
      showSearchEverywhere: false,
    }
  }

  if (scope === 'location' && locationSearch) {
    const placeName = getLocationShortName(locationSearch)

    if (specialtyFilter) {
      return {
        primary: `${displayCount} ${specialtyFilter} shops near ${placeName}`,
        showSearchEverywhere,
      }
    }

    return {
      primary: `${formatShopCount(displayCount)} near ${placeName}`,
      showSearchEverywhere,
    }
  }

  if (specialtyFilter) {
    return {
      primary: `${displayCount} ${specialtyFilter} shops in this map area`,
      showSearchEverywhere,
    }
  }

  return {
    primary: `${formatShopCount(displayCount)} in this map area`,
    showSearchEverywhere,
  }
}
