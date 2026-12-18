import { createClient } from '@supabase/supabase-js'
import type { VercelRequest } from '@vercel/node'

function normalizeSupabaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, '').replace(/\/rest\/v1\/?$/, '')
}

function getSupabaseAnonKey(): string | undefined {
  return process.env.VITE_SUPABASE_ANON_KEY?.trim() || process.env.SUPABASE_ANON_KEY?.trim()
}

function getSupabaseUrl(): string | undefined {
  return process.env.VITE_SUPABASE_URL?.trim() || process.env.SUPABASE_URL?.trim()
}

export function getBearerToken(req: VercelRequest): string | null {
  const header = req.headers.authorization
  if (!header?.startsWith('Bearer ')) return null
  const token = header.slice('Bearer '.length).trim()
  return token || null
}

export async function getModerationAdmin(token: string): Promise<{ id: string } | null> {
  const supabaseUrl = getSupabaseUrl()
  const anonKey = getSupabaseAnonKey()
  if (!supabaseUrl || !anonKey) return null

  const supabase = createClient(normalizeSupabaseUrl(supabaseUrl), anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  const { data: userData, error: userError } = await supabase.auth.getUser(token)
  if (userError || !userData.user) return null

  const authed = createClient(normalizeSupabaseUrl(supabaseUrl), anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  })

  const { data: isAdmin, error: adminError } = await authed.rpc('is_moderation_admin')
  if (adminError || !isAdmin) return null
  return { id: userData.user.id }
}

export async function requireModerationAdmin(token: string): Promise<boolean> {
  return (await getModerationAdmin(token)) != null
}
