import type { PostgrestError } from '@supabase/supabase-js'
import { supabase } from './supabase'

function formatSupabaseError(error: PostgrestError, fallback: string): string {
  const parts = [error.message, error.details, error.hint].filter(Boolean)
  return parts.length > 0 ? parts.join(' — ') : fallback
}

export async function isFollowingUser(followerId: string, followedId: string): Promise<boolean> {
  const { data, error } = await supabase
    .from('follows')
    .select('follower_id')
    .eq('follower_id', followerId)
    .eq('followed_id', followedId)
    .maybeSingle()

  if (error) throw new Error(formatSupabaseError(error, 'Failed to check follow status'))
  return data != null
}

export async function followUser(followerId: string, followedId: string): Promise<void> {
  const { error } = await supabase.from('follows').insert({
    follower_id: followerId,
    followed_id: followedId,
  })

  if (error) throw new Error(formatSupabaseError(error, 'Failed to follow user'))
}

export async function unfollowUser(followerId: string, followedId: string): Promise<void> {
  const { error } = await supabase
    .from('follows')
    .delete()
    .eq('follower_id', followerId)
    .eq('followed_id', followedId)

  if (error) throw new Error(formatSupabaseError(error, 'Failed to unfollow user'))
}

export async function getFollowedUserIds(followerId: string): Promise<string[]> {
  const { data, error } = await supabase
    .from('follows')
    .select('followed_id')
    .eq('follower_id', followerId)

  if (error) throw new Error(formatSupabaseError(error, 'Failed to load followed users'))
  return (data ?? []).map((row) => row.followed_id)
}

export type SuggestedUser = {
  user_id: string
  display_name: string | null
  avatar_url: string | null
  activity_count: number
}

export async function getSuggestedUsers(limitCount = 6): Promise<SuggestedUser[]> {
  const { data, error } = await supabase.rpc('get_suggested_users', {
    limit_count: limitCount,
  })

  if (error) throw new Error(formatSupabaseError(error, 'Failed to load suggested users'))
  return (data ?? []) as SuggestedUser[]
}
