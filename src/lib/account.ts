import type { PostgrestError } from '@supabase/supabase-js'
import { supabase } from './supabase'
import { deleteAllVisitPhotosForUser } from './visitPhotos'

const PASSWORD_RESET_REDIRECT = 'https://attyc.co/reset-password'

function formatSupabaseError(error: PostgrestError, fallback: string): string {
  const parts = [error.message, error.details, error.hint].filter(Boolean)
  return parts.length > 0 ? parts.join(' — ') : fallback
}

export async function requestPasswordReset(email: string): Promise<void> {
  const trimmedEmail = email.trim()
  if (!trimmedEmail) {
    throw new Error('Email is required')
  }

  const { error } = await supabase.auth.resetPasswordForEmail(trimmedEmail, {
    redirectTo: PASSWORD_RESET_REDIRECT,
  })

  if (error) throw new Error(error.message || 'Failed to send password reset email')
}

export async function updatePassword(newPassword: string): Promise<void> {
  if (newPassword.length < 6) {
    throw new Error('Password must be at least 6 characters')
  }

  const { error } = await supabase.auth.updateUser({ password: newPassword })
  if (error) throw new Error(error.message || 'Failed to update password')
}

export async function deleteOwnAccount(userId: string): Promise<void> {
  await deleteAllVisitPhotosForUser(userId)

  const { error } = await supabase.rpc('delete_own_account')
  if (error) throw new Error(formatSupabaseError(error, 'Failed to delete account'))
}
