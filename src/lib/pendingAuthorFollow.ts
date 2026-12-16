const STORAGE_KEY = 'attyc.pendingAuthorFollow'

export type PendingAuthorFollow = {
  displayName: string
  returnPath: string
}

export function savePendingAuthorFollow(payload: PendingAuthorFollow): void {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(payload))
  } catch {
    // ignore
  }
}

export function loadPendingAuthorFollow(): PendingAuthorFollow | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as PendingAuthorFollow
    if (!parsed?.displayName?.trim()) return null
    return {
      displayName: parsed.displayName.trim(),
      returnPath: parsed.returnPath || '/events',
    }
  } catch {
    return null
  }
}

export function clearPendingAuthorFollow(): void {
  try {
    sessionStorage.removeItem(STORAGE_KEY)
  } catch {
    // ignore
  }
}
