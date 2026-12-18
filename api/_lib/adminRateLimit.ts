const WINDOW_MS = 60 * 60 * 1000
const LIMIT = 60

const hitsByUser = new Map<string, number[]>()

export function takeAdminRateLimit(userId: string): { ok: true } | { ok: false; retryAfterSeconds: number } {
  const now = Date.now()
  const recent = (hitsByUser.get(userId) ?? []).filter((at) => now - at < WINDOW_MS)
  if (recent.length >= LIMIT) {
    const oldest = recent[0] ?? now
    hitsByUser.set(userId, recent)
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + WINDOW_MS - now) / 1000))
    return { ok: false, retryAfterSeconds }
  }
  recent.push(now)
  hitsByUser.set(userId, recent)
  return { ok: true }
}
