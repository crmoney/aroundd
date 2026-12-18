import { supabase } from './supabase'

export async function requestPasswordReset(email: string): Promise<void> {
  const trimmedEmail = email.trim()
  if (!trimmedEmail) {
    throw new Error('Email is required')
  }

  const redirectTo = `${window.location.origin}/reset-password`
  const { error } = await supabase.auth.resetPasswordForEmail(trimmedEmail, {
    redirectTo,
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
