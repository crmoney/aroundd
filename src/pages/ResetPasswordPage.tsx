import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { updatePassword } from '../lib/account'
import { supabase } from '../lib/supabase'
import { LiveAlert, LiveStatus } from '../components/LiveMessage'

export function ResetPasswordPage() {
  const navigate = useNavigate()
  const [checking, setChecking] = useState(true)
  const [recoveryReady, setRecoveryReady] = useState(false)
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false

    supabase.auth.getSession().then(({ data: { session } }) => {
      if (cancelled) return
      if (session) setRecoveryReady(true)
      setChecking(false)
    })

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (cancelled) return
      if (event === 'PASSWORD_RECOVERY' || session) {
        setRecoveryReady(true)
      }
      setChecking(false)
    })

    return () => {
      cancelled = true
      subscription.unsubscribe()
    }
  }, [])

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    setError(null)

    if (password !== confirmPassword) {
      setError('Passwords do not match')
      return
    }

    setSubmitting(true)

    try {
      await updatePassword(password)
      navigate('/shops?passwordUpdated=1', { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reset password')
    } finally {
      setSubmitting(false)
    }
  }

  if (checking) {
    return (
      <section className="page sign-in-page">
        <LiveStatus message="Loading reset link…" />
      </section>
    )
  }

  if (!recoveryReady) {
    return (
      <section className="page sign-in-page">
        <Link to="/sign-in" className="back-link">
          &larr; Back to sign in
        </Link>
        <h1>Reset password</h1>
        <p className="lead">
          This reset link is invalid or has expired. Request a new one from the sign-in page.
        </p>
        <Link to="/sign-in" className="button">
          Go to sign in
        </Link>
      </section>
    )
  }

  return (
    <section className="page sign-in-page">
      <Link to="/sign-in" className="back-link">
        &larr; Back to sign in
      </Link>

      <div className="auth-prompt">
        <h2>Set a new password</h2>
        <p className="form-help">Choose a new password for your aroundd account.</p>

        <form className="stack-form" onSubmit={handleSubmit}>
          <label className="field">
            <span>New password</span>
            <input
              type="password"
              autoComplete="new-password"
              required
              minLength={6}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </label>

          <label className="field">
            <span>Confirm new password</span>
            <input
              type="password"
              autoComplete="new-password"
              required
              minLength={6}
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
            />
          </label>

          <LiveAlert message={error} />

          <button type="submit" className="button" disabled={submitting}>
            {submitting ? 'Saving…' : 'Update password'}
          </button>
        </form>
      </div>
    </section>
  )
}
