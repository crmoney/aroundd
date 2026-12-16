import { getInventoryLabel, getShopTypeLabel } from '../lib/shopLabels'
import type { ShopInventory, ShopType } from '../types/database'

type ShopMetaBadgesProps = {
  shopType: ShopType
  inventory: ShopInventory | null
  className?: string
}

export function ShopMetaBadges({ shopType, inventory, className }: ShopMetaBadgesProps) {
  const inventoryLabel = getInventoryLabel(inventory)

  return (
    <div className={className ?? 'shop-meta-badges'}>
      <span className="shop-meta-badge">{getShopTypeLabel(shopType)}</span>
      {inventoryLabel && inventory ? (
        <span className={`shop-meta-badge shop-meta-badge-inventory-${inventory}`}>
          {inventoryLabel}
        </span>
      ) : null}
    </div>
  )
}
