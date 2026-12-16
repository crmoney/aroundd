type ShopAddressInput = {
  address: string
  city?: string | null
  state?: string | null
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function addressIncludesPart(address: string, part: string): boolean {
  const trimmed = part.trim()
  if (!trimmed) return true

  const pattern = new RegExp(`(?:^|,\\s*)${escapeRegExp(trimmed)}(?:\\s*,|\\s+\\d{5}|\\s*$)`, 'i')
  return pattern.test(address.trim())
}

export function formatShopAddress({ address, city, state }: ShopAddressInput): string {
  const street = address.trim()
  const cityState = [city, state].filter(Boolean).join(', ')

  if (!street) {
    return cityState || 'Location unknown'
  }

  if (!cityState) {
    return street
  }

  if (city && addressIncludesPart(street, city)) {
    if (!state || addressIncludesPart(street, state)) {
      return street
    }
  }

  return `${street}, ${cityState}`
}
