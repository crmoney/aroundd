function getSubmitErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message
  if (err && typeof err === 'object') {
    const record = err as { message?: string; details?: string; hint?: string }
    return [record.message, record.details, record.hint].filter(Boolean).join(' — ')
  }
  return ''
}

export function formatRateLimitSubmitError(err: unknown, fallback: string): string {
  const message = getSubmitErrorMessage(err)
  if (!/rate limit exceeded/i.test(message)) {
    return message || fallback
  }

  const friendlyMessage = message.replace(/^.*?rate limit exceeded[:\s—-]+/i, '').trim()
  return friendlyMessage || message
}
