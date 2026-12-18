export const CHAIN_BLOCKLIST = [
  'Barnes & Noble',
  'Barnes and Noble',
  'Books-A-Million',
  'Books A Million',
  'Hudson Booksellers',
  'Hudson News',
  'FYE',
  'For Your Entertainment',
] as const

export const CHAIN_ALLOWLIST = ['Half Price Books'] as const

export const BLOCKED_CHAIN_MESSAGE =
  "Chains can't be added. Think we got this wrong? Email hello@createmoney.co."

export const ARCHIVED_SHOP_MESSAGE =
  "This place is already in our system but isn't listed yet. Email hello@createmoney.co and we'll get it added."

function normalizeForMatch(value: string): string {
  return value.toLowerCase().replace(/\s+/g, ' ').trim()
}

function matchesPhrase(name: string, phrase: string): boolean {
  const normalizedName = normalizeForMatch(name)
  const normalizedPhrase = normalizeForMatch(phrase)

  if (normalizedName === normalizedPhrase) {
    return true
  }

  const escaped = normalizedPhrase
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    .replace(/\s+/g, '\\s+')
  const pattern = new RegExp(`(?:^|[^a-z0-9])${escaped}(?:[^a-z0-9]|$)`, 'i')
  return pattern.test(name)
}

export function isBlockedChainName(name: string): boolean {
  const trimmed = name.trim()
  if (!trimmed) return false

  for (const allowed of CHAIN_ALLOWLIST) {
    if (matchesPhrase(trimmed, allowed)) {
      return false
    }
  }

  for (const blocked of CHAIN_BLOCKLIST) {
    if (matchesPhrase(trimmed, blocked)) {
      return true
    }
  }

  return false
}
