import type { PostgrestError } from '@supabase/supabase-js'
import { getProfilesByIds, type PublicProfile } from './profiles'
import { supabase } from './supabase'
import type { ShopComment } from '../types/database'

export type ShopCommentDisplay = ShopComment & {
  author: PublicProfile | null
}

export type ShopCommentThread = {
  question: ShopCommentDisplay
  replies: ShopCommentDisplay[]
}

function formatSupabaseError(error: PostgrestError, fallback: string): string {
  const parts = [error.message, error.details, error.hint].filter(Boolean)
  return parts.length > 0 ? parts.join(' — ') : fallback
}

export function groupShopComments(comments: ShopCommentDisplay[]): ShopCommentThread[] {
  const repliesByParent = new Map<string, ShopCommentDisplay[]>()
  const questions: ShopCommentDisplay[] = []

  for (const comment of comments) {
    if (comment.parent_id) {
      const existing = repliesByParent.get(comment.parent_id) ?? []
      existing.push(comment)
      repliesByParent.set(comment.parent_id, existing)
    } else {
      questions.push(comment)
    }
  }

  return questions.map((question) => ({
    question,
    replies: (repliesByParent.get(question.id) ?? []).sort((a, b) =>
      a.created_at.localeCompare(b.created_at),
    ),
  }))
}

export async function getShopComments(shopId: string): Promise<ShopCommentDisplay[]> {
  const { data, error } = await supabase
    .from('shop_comments')
    .select('*')
    .eq('shop_id', shopId)
    .eq('is_removed', false)
    .order('created_at', { ascending: false })

  if (error) throw error

  const comments = data ?? []
  const profileMap = await getProfilesByIds(
    comments
      .map((comment) => comment.user_id)
      .filter((userId): userId is string => userId != null),
  )

  return comments.map((comment) => ({
    ...comment,
    parent_id: comment.parent_id ?? null,
    resolved: comment.resolved ?? false,
    author: comment.user_id ? (profileMap.get(comment.user_id) ?? null) : null,
  }))
}

export async function submitShopComment(
  shopId: string,
  userId: string,
  body: string,
  parentId: string | null = null,
): Promise<void> {
  const trimmed = body.trim()
  if (!trimmed) {
    throw new Error('Comment cannot be empty')
  }

  const { error } = await supabase.from('shop_comments').insert({
    shop_id: shopId,
    user_id: userId,
    parent_id: parentId,
    body: trimmed,
    resolved: false,
  })

  if (error) throw error
}

export async function updateShopCommentBody(
  commentId: string,
  body: string,
): Promise<void> {
  const trimmed = body.trim()
  if (!trimmed) {
    throw new Error('Comment cannot be empty')
  }

  const { error } = await supabase
    .from('shop_comments')
    .update({ body: trimmed })
    .eq('id', commentId)

  if (error) {
    throw new Error(formatSupabaseError(error, 'Failed to update comment'))
  }
}

export async function setShopCommentResolved(
  commentId: string,
  resolved: boolean,
): Promise<void> {
  const { error } = await supabase
    .from('shop_comments')
    .update({ resolved })
    .eq('id', commentId)

  if (error) {
    throw new Error(formatSupabaseError(error, 'Failed to update question status'))
  }
}

export async function deleteShopComment(commentId: string): Promise<void> {
  const { error } = await supabase.from('shop_comments').delete().eq('id', commentId)

  if (error) {
    throw new Error(formatSupabaseError(error, 'Failed to delete comment'))
  }
}

export function isEditBlockedByRepliesError(message: string): boolean {
  return /can't be edited anymore since it has replies/i.test(message)
}
