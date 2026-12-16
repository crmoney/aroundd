const MIN_HOST_GAP_MS = 1000

const lastRequestAtByHost = new Map<string, number>()
const hostQueueTail = new Map<string, Promise<unknown>>()

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function parseRetryAfterMs(header: string | null): number | null {
  if (!header?.trim()) return null
  const asSeconds = Number.parseInt(header.trim(), 10)
  if (Number.isFinite(asSeconds)) return asSeconds * 1000
  const asDate = Date.parse(header)
  if (Number.isFinite(asDate)) return Math.max(0, asDate - Date.now())
  return null
}

export async function runWithHostThrottle<T>(hostname: string, fn: () => Promise<T>): Promise<T> {
  const host = hostname.toLowerCase()
  const previous = hostQueueTail.get(host) ?? Promise.resolve()

  const run = previous.then(async () => {
    const lastAt = lastRequestAtByHost.get(host) ?? 0
    const waitMs = Math.max(0, MIN_HOST_GAP_MS - (Date.now() - lastAt))
    if (waitMs > 0) await sleep(waitMs)
    lastRequestAtByHost.set(host, Date.now())
    return fn()
  })

  hostQueueTail.set(host, run.then(
    () => undefined,
    () => undefined,
  ))

  return run
}

export async function fetchWithHostPolicies(
  url: URL,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  return runWithHostThrottle(url.hostname, async () => {
    const attempt = async (): Promise<Response> => {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), timeoutMs)
      try {
        return await fetch(url.toString(), { ...init, signal: controller.signal })
      } finally {
        clearTimeout(timer)
      }
    }

    let response = await attempt()
    if (response.status === 429 || response.status === 503) {
      const retryMs = Math.min(parseRetryAfterMs(response.headers.get('retry-after')) ?? 10_000, 60_000)
      await sleep(retryMs)
      response = await attempt()
      if (response.status === 429 || response.status === 503) {
        throw new Error('rate_limited')
      }
    }
    return response
  })
}
