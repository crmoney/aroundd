const AUTHOR_HONORIFIC_PREFIX =
  /^(?:(?:dr|prof|professor|judge|justice|mr|mrs|ms|miss|sir|dame|rev|reverend|hon)\.?\s+)+/iu

function stripLeadingAuthorHonorifics(name: string): string {
  let value = name.trim()
  for (let i = 0; i < 6; i += 1) {
    const next = value.replace(AUTHOR_HONORIFIC_PREFIX, '').trim()
    if (next === value) break
    value = next
  }
  return value
}

/** Normalize author names for matching follows to event people / titles. */
export function authorKey(name: string): string {
  return stripLeadingAuthorHonorifics(name)
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[''.,]/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
}

export function authorSlug(name: string): string {
  const key = authorKey(name)
  return key ? key.replace(/\s+/g, '-') : ''
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** True when every word in `displayName` appears in `title` with word boundaries. */
export function titleContainsAuthorName(title: string, displayName: string): boolean {
  const name = displayName.trim()
  if (!name) return false
  const parts = name.split(/\s+/).filter(Boolean)
  if (parts.length === 0) return false
  for (const part of parts) {
    const re = new RegExp(`\\b${escapeRegExp(part)}\\b`, 'i')
    if (!re.test(title)) return false
  }
  return true
}

export function eventMatchesAuthorFollow(
  event: { title: string; people: string[] },
  followAuthorKey: string,
  followDisplayName: string,
): boolean {
  if (
    event.people.some((person) => person.trim() && authorKey(person) === followAuthorKey)
  ) {
    return true
  }
  return titleContainsAuthorName(event.title, followDisplayName)
}

/** Pick the most common spelling for an author_key among event people strings. */
export function mostCommonAuthorDisplayName(
  peopleNames: string[],
  key: string,
): string | null {
  const counts = new Map<string, number>()
  for (const name of peopleNames) {
    if (!name.trim() || authorKey(name) !== key) continue
    const trimmed = name.trim()
    counts.set(trimmed, (counts.get(trimmed) ?? 0) + 1)
  }
  let best: string | null = null
  let bestCount = 0
  for (const [name, count] of counts) {
    if (count > bestCount || (count === bestCount && best && name.localeCompare(best) < 0)) {
      best = name
      bestCount = count
    }
  }
  return best
}
