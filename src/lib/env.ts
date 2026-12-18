function optionalEnv(name: keyof ImportMetaEnv): string | undefined {
  const value = import.meta.env[name]?.trim()
  return value || undefined
}

/** Strip trailing slashes and /rest/v1 — supabase-js appends /rest/v1 itself. */
export function normalizeSupabaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, '').replace(/\/rest\/v1\/?$/, '')
}

const supabaseUrl = optionalEnv('VITE_SUPABASE_URL')
const supabaseAnonKey = optionalEnv('VITE_SUPABASE_ANON_KEY')

export const env = {
  supabaseUrl: supabaseUrl ? normalizeSupabaseUrl(supabaseUrl) : '',
  supabaseAnonKey: supabaseAnonKey ?? '',
  sentryDsn: optionalEnv('VITE_SENTRY_DSN'),
}

export function assertSupabaseConfigured(): void {
  if (!env.supabaseUrl || !env.supabaseAnonKey) {
    throw new Error('Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to .env.local')
  }
}
