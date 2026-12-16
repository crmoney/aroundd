/** Display price on cards; numeric-only values become USD with two decimals. */
export function formatEventPriceLabel(
  isFree: boolean,
  priceText: string | null | undefined,
): string | null {
  if (isFree) return 'Free'
  const raw = priceText?.trim()
  if (!raw) return null
  if (/^\d+(\.\d+)?$/.test(raw)) {
    const num = Number.parseFloat(raw)
    return `$${num.toFixed(2)}`
  }
  return raw
}

/** Format imported offer price for the admin price field. */
export function formatImportedOfferPrice(
  price: number | string | undefined,
  currency?: string,
): string | null {
  if (price == null || price === '') return null
  const num = typeof price === 'number' ? price : Number.parseFloat(String(price))
  if (!Number.isFinite(num)) return null
  const code = (currency ?? 'USD').toUpperCase()
  if (code === 'USD') return `$${num.toFixed(2)}`
  return `${num.toFixed(2)} ${code}`
}
