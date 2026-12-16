type AuthErrorLike = {
  message?: string
  code?: string
}

function mapKnownAuthMessage(message: string, code?: string): string {
  if (code === 'email_not_confirmed' || /email not confirmed/i.test(message)) {
    return 'Please confirm your email first — check your inbox for the confirmation link, then sign in.'
  }

  if (
    code === 'invalid_credentials' ||
    /invalid login credentials/i.test(message) ||
    /invalid email or password/i.test(message)
  ) {
    return 'Incorrect email or password.'
  }

  if (/user already registered/i.test(message)) {
    return 'An account with this email already exists. Try signing in instead.'
  }

  return message
}

export function formatAuthError(error: unknown): string {
  if (error instanceof Error) {
    const mapped = mapKnownAuthMessage(error.message, (error as AuthErrorLike).code)
    return mapped || 'Authentication failed'
  }

  if (error && typeof error === 'object' && 'message' in error) {
    const authError = error as AuthErrorLike
    const mapped = mapKnownAuthMessage(authError.message ?? '', authError.code)
    return mapped || 'Authentication failed'
  }

  return 'Authentication failed'
}
