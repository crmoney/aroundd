import type { ShopActiveFilterChip } from '../lib/shopsActiveFilters'

type ShopFilterChipsProps = {
  chips: ShopActiveFilterChip[]
  onRemove: (chipId: string) => void
  onClearAll: () => void
}

export function ShopFilterChips({ chips, onRemove, onClearAll }: ShopFilterChipsProps) {
  if (chips.length === 0) return null

  return (
    <div className="shop-filter-chips" aria-label="Active filters">
      {chips.map((chip) => (
        <span key={chip.id} className="shop-filter-chip shop-meta-badge">
          <span className="shop-filter-chip-label">{chip.label}</span>
          <button
            type="button"
            className="shop-filter-chip-remove"
            aria-label={chip.removeAriaLabel}
            onClick={() => onRemove(chip.id)}
          >
            <span aria-hidden="true">✕</span>
          </button>
        </span>
      ))}
      <button type="button" className="text-button shop-filter-clear-all" onClick={onClearAll}>
        Clear all
      </button>
    </div>
  )
}
