const CHUNK_RELOAD_KEY = 'aroundd-chunk-reload'

const CHUNK_LOAD_ERROR =
  /Failed to fetch dynamically imported module|Loading chunk [\da-zA-Z_-]+ failed|Importing a module script failed/i

function isChunkLoadError(message: string): boolean {
  return CHUNK_LOAD_ERROR.test(message)
}

function tryReloadOnce(): void {
  try {
    if (sessionStorage.getItem(CHUNK_RELOAD_KEY)) return
    sessionStorage.setItem(CHUNK_RELOAD_KEY, '1')
    window.location.reload()
  } catch {
    // sessionStorage may be unavailable; skip auto-reload
  }
}

function handleChunkLoadFailure(reason: unknown): void {
  const message =
    reason instanceof Error
      ? reason.message
      : typeof reason === 'string'
        ? reason
        : String(reason)

  if (!isChunkLoadError(message)) return
  tryReloadOnce()
}

export function initChunkLoadRecovery(): void {
  try {
    sessionStorage.removeItem(CHUNK_RELOAD_KEY)
  } catch {
    // ignore
  }

  window.addEventListener('error', (event) => {
    const message = event.message || (event.error instanceof Error ? event.error.message : '')
    if (isChunkLoadError(message)) tryReloadOnce()
  })

  window.addEventListener('unhandledrejection', (event) => {
    handleChunkLoadFailure(event.reason)
  })
}
