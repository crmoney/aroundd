import { authorKey } from './authorNormalize'
import { supabase } from './supabase'

export type AuthorFollow = {
  author_key: string
  author_name: string
  created_at: string
}

export type AlertPreferences = {
  user_id: string
  area_label: string | null
  area_lat: number | null
  area_lng: number | null
  radius_miles: number
  email_alerts: boolean
  updated_at: string
}

export async function listAuthorFollows(userId: string): Promise<AuthorFollow[]> {
  const { data, error } = await supabase
    .from('author_follows')
    .select('author_key, author_name, created_at')
    .eq('user_id', userId)
    .order('author_name', { ascending: true })

  if (error) throw new Error(error.message || 'Failed to load author follows')
  return data ?? []
}

export async function isFollowingAuthor(userId: string, personName: string): Promise<boolean> {
  const key = authorKey(personName)
  if (!key) return false
  const { data, error } = await supabase
    .from('author_follows')
    .select('author_key')
    .eq('user_id', userId)
    .eq('author_key', key)
    .maybeSingle()

  if (error) throw new Error(error.message || 'Failed to check follow')
  return Boolean(data)
}

export async function followAuthor(userId: string, authorName: string): Promise<void> {
  const key = authorKey(authorName)
  if (!key) throw new Error('Invalid author name')
  const { error } = await supabase.from('author_follows').upsert(
    {
      user_id: userId,
      author_key: key,
      author_name: authorName.trim(),
    },
    { onConflict: 'user_id,author_key' },
  )
  if (error) throw new Error(error.message || 'Failed to follow author')
}

export async function unfollowAuthor(userId: string, followAuthorKey: string): Promise<void> {
  const { error } = await supabase
    .from('author_follows')
    .delete()
    .eq('user_id', userId)
    .eq('author_key', followAuthorKey)

  if (error) throw new Error(error.message || 'Failed to unfollow author')
}

export async function getAlertPreferences(userId: string): Promise<AlertPreferences | null> {
  const { data, error } = await supabase
    .from('alert_preferences')
    .select('user_id, area_label, area_lat, area_lng, radius_miles, email_alerts, updated_at')
    .eq('user_id', userId)
    .maybeSingle()

  if (error) throw new Error(error.message || 'Failed to load alert preferences')
  return data as AlertPreferences | null
}

export async function upsertAlertPreferences(
  userId: string,
  prefs: {
    area_label: string | null
    area_lat: number | null
    area_lng: number | null
    radius_miles: number
    email_alerts: boolean
  },
): Promise<void> {
  const { error } = await supabase.from('alert_preferences').upsert(
    {
      user_id: userId,
      ...prefs,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id' },
  )
  if (error) throw new Error(error.message || 'Failed to save alert preferences')
}

export async function setEmailAlerts(userId: string, enabled: boolean): Promise<void> {
  const { error } = await supabase
    .from('alert_preferences')
    .update({ email_alerts: enabled, updated_at: new Date().toISOString() })
    .eq('user_id', userId)

  if (error) throw new Error(error.message || 'Failed to update email alerts')
}
