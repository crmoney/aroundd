import type { PostgrestError } from '@supabase/supabase-js'
import { getProfilesByIds } from './profiles'
import { supabase } from './supabase'
import type { Notification, NotificationDisplay } from '../types/database'

function formatSupabaseError(error: PostgrestError, fallback: string): string {
  const parts = [error.message, error.details, error.hint].filter(Boolean)
  return parts.length > 0 ? parts.join(' — ') : fallback
}

export function formatRelativeNotificationTime(isoDate: string): string {
  const diffMs = Date.now() - new Date(isoDate).getTime()
  const diffMinutes = Math.floor(diffMs / 60_000)

  if (diffMinutes < 1) return 'Just now'
  if (diffMinutes < 60) return `${diffMinutes}m ago`

  const diffHours = Math.floor(diffMinutes / 60)
  if (diffHours < 24) return `${diffHours}h ago`

  const diffDays = Math.floor(diffHours / 24)
  if (diffDays < 7) return `${diffDays}d ago`

  return new Date(isoDate).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  })
}

export async function getUnreadNotificationCount(userId: string): Promise<number> {
  const { count, error } = await supabase
    .from('notifications')
    .select('*', { count: 'exact', head: true })
    .eq('user_id', userId)
    .eq('read', false)

  if (error) throw new Error(formatSupabaseError(error, 'Failed to load notification count'))
  return count ?? 0
}

export async function getRecentNotifications(userId: string): Promise<NotificationDisplay[]> {
  const { data, error } = await supabase
    .from('notifications')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(20)

  if (error) throw new Error(formatSupabaseError(error, 'Failed to load notifications'))

  const rows = (data ?? []) as Notification[]
  const actorIds = rows
    .map((row) => row.actor_id)
    .filter((id): id is string => id != null)
  const profiles = await getProfilesByIds(actorIds)

  return rows.map((row) => ({
    ...row,
    actor_display_name: row.actor_id
      ? profiles.get(row.actor_id)?.display_name ?? 'Someone'
      : 'Someone',
  }))
}

export async function markAllNotificationsRead(userId: string): Promise<void> {
  const { error } = await supabase
    .from('notifications')
    .update({ read: true })
    .eq('user_id', userId)
    .eq('read', false)

  if (error) throw new Error(formatSupabaseError(error, 'Failed to mark notifications as read'))
}

export function getNotificationLink(notification: NotificationDisplay): string | null {
  switch (notification.type) {
    case 'comment_reply':
      if (notification.shop_id && notification.parent_comment_id) {
        return `/shops/${notification.shop_id}#shop-question-${notification.parent_comment_id}`
      }
      if (notification.shop_id) {
        return `/shops/${notification.shop_id}`
      }
      return null
    case 'followed_user_post':
      if (notification.feed_post_id) {
        return `/feed/posts/${notification.feed_post_id}`
      }
      if (notification.actor_id) {
        return `/profile/${notification.actor_id}`
      }
      return '/feed'
    case 'feed_post_comment_reply':
      if (notification.parent_comment_id) {
        return `/feed/posts/${notification.parent_comment_id}`
      }
      return '/feed'
    default:
      return null
  }
}

export function getNotificationMessage(notification: NotificationDisplay): string | null {
  switch (notification.type) {
    case 'comment_reply':
      return `${notification.actor_display_name} replied to your question`
    case 'followed_user_post':
      return `${notification.actor_display_name} posted something new`
    case 'feed_post_comment_reply':
      return `${notification.actor_display_name} replied to your comment`
    default:
      return null
  }
}

export type NotificationViewModel = {
  message: string
  link: string
}

export function getNotificationDisplay(
  notification: NotificationDisplay,
): NotificationViewModel | null {
  const message = getNotificationMessage(notification)
  const link = getNotificationLink(notification)
  if (!message || !link) return null
  return { message, link }
}
