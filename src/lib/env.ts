function requireEnv(name: keyof ImportMetaEnv): string {
  const value = import.meta.env[name]
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`)
  }
  return value
}

function optionalEnv(name: keyof ImportMetaEnv): string | undefined {
  const value = import.meta.env[name]?.trim()
  return value || undefined
}

/** Strip trailing slashes and /rest/v1 — supabase-js appends /rest/v1 itself. */
export function normalizeSupabaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, '').replace(/\/rest\/v1\/?$/, '')
}

export const env = {
  supabaseUrl: normalizeSupabaseUrl(requireEnv('VITE_SUPABASE_URL')),
  supabaseAnonKey: requireEnv('VITE_SUPABASE_ANON_KEY'),
  sentryDsn: optionalEnv('VITE_SENTRY_DSN'),
}
