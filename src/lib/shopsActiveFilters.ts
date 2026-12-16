import type { LocationSearch } from '../hooks/useShopsResults'
import { getLocationShortName } from './shopMapUtils'
import { INVENTORY_OPTIONS, SHOP_TYPE_LABELS, type ShopType } from '../types/database'

const ALL = 'all'

export type ShopActiveFilterChip = {
  id: string
  label: string
  removeAriaLabel: string
}

type ActiveFilterState = {
  searchFilter: string
  shopTypeFilter: string
  inventoryFilter: string
  specialtyFilter: string
  cityFilter: string
  locationSearch: LocationSearch | null
}

export function hasActiveShopFilters(state: ActiveFilterState): boolean {
  return buildActiveFilterChips(state).length > 0
}

export function buildActiveFilterChips(state: ActiveFilterState): ShopActiveFilterChip[] {
  const chips: ShopActiveFilterChip[] = []

  const searchTerm = state.searchFilter.trim()
  if (searchTerm) {
    chips.push({
      id: 'search',
      label: `"${searchTerm}"`,
      removeAriaLabel: `Remove search for ${searchTerm}`,
    })
  }

  if (state.shopTypeFilter !== ALL) {
    const label = SHOP_TYPE_LABELS[state.shopTypeFilter as ShopType] ?? state.shopTypeFilter
    chips.push({
      id: 'shopType',
      label,
      removeAriaLabel: `Remove ${label} filter`,
    })
  }

  if (state.inventoryFilter !== ALL) {
    const label =
      INVENTORY_OPTIONS.find((option) => option.value === state.inventoryFilter)?.label ??
      state.inventoryFilter
    chips.push({
      id: 'inventory',
      label,
      removeAriaLabel: `Remove ${label} filter`,
    })
  }

  if (state.specialtyFilter !== ALL) {
    chips.push({
      id: 'specialty',
      label: state.specialtyFilter,
      removeAriaLabel: `Remove ${state.specialtyFilter} filter`,
    })
  }

  if (state.cityFilter.trim()) {
    chips.push({
      id: 'city',
      label: state.cityFilter.trim(),
      removeAriaLabel: `Remove ${state.cityFilter.trim()} filter`,
    })
  }

  if (state.locationSearch) {
    const placeName = getLocationShortName(state.locationSearch)
    chips.push({
      id: 'location',
      label: `Near ${placeName}`,
      removeAriaLabel: `Remove near ${placeName} filter`,
    })
  }

  return chips
}

export type ShopFilterHighlightKey = 'specialty' | 'shopType' | 'inventory'

export function filterHighlightClass(
  filterKey: ShopFilterHighlightKey,
  highlightedFilter: ShopFilterHighlightKey | null,
): string {
  return highlightedFilter === filterKey ? ' shop-filter--highlight' : ''
}
