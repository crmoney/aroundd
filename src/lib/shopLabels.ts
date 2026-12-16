import {
  INVENTORY_LABELS,
  SHOP_TYPE_LABELS,
  type ShopInventory,
  type ShopType,
} from '../types/database'

export function getShopTypeLabel(shopType: ShopType): string {
  return SHOP_TYPE_LABELS[shopType] ?? shopType
}

export function getInventoryLabel(inventory: ShopInventory | null): string | null {
  if (!inventory) return null
  return INVENTORY_LABELS[inventory]
}
