import { useState, type FormEvent } from 'react'
import { requestPasswordReset } from '../lib/account'
import { formatAuthError } from '../lib/authErrors'
import { useAuth } from '../lib/auth'
import { LiveAlert, LiveStatus } from './LiveMessage'

type AuthPromptProps = {
  title: string
  description: string
}

export function AuthPrompt({ title, description }: AuthPromptProps) {
  const { signIn } = useAuth()
  const [mode, setMode] = useState<'sign-in' | 'reset'>('sign-in')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [resetSent, setResetSent] = useState(false)

  async function handleSignIn(event: FormEvent) {
    event.preventDefault()
    setSubmitting(true)
    setError(null)
    try {
      await signIn(email.trim(), password)
    } catch (err) {
      setError(formatAuthError(err))
    } finally {
      setSubmitting(false)
    }
  }

  async function handleReset(event: FormEvent) {
    event.preventDefault()
    setSubmitting(true)
    setError(null)
    try {
      await requestPasswordReset(email)
      setResetSent(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send reset email')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="auth-prompt">
      <h1>{title}</h1>
      <p className="lead">{description}</p>

      {mode === 'sign-in' ? (
        <form className="stack-form" onSubmit={handleSignIn}>
          <label className="field">
            <span>Email</span>
            <input
              type="email"
              autoComplete="email"
              value={email}
              required
              onChange={(event) => setEmail(event.target.value)}
            />
          </label>
          <label className="field">
            <span>Password</span>
            <input
              type="password"
              autoComplete="current-password"
              value={password}
              required
              onChange={(event) => setPassword(event.target.value)}
            />
          </label>
          <button className="button" type="submit" disabled={submitting}>
            {submitting ? 'Signing in…' : 'Sign in'}
          </button>
          <button
            type="button"
            className="text-button"
            onClick={() => {
              setMode('reset')
              setError(null)
              setResetSent(false)
            }}
          >
            Forgot password
          </button>
        </form>
      ) : (
        <form className="stack-form" onSubmit={handleReset}>
          {resetSent ? (
            <LiveStatus message="Check your email for a link to reset your password." />
          ) : (
            <>
              <label className="field">
                <span>Email</span>
                <input
                  type="email"
                  autoComplete="email"
                  value={email}
                  required
                  onChange={(event) => setEmail(event.target.value)}
                />
              </label>
              <button className="button" type="submit" disabled={submitting}>
                {submitting ? 'Sending…' : 'Send reset link'}
              </button>
            </>
          )}
          <button
            type="button"
            className="text-button"
            onClick={() => {
              setMode('sign-in')
              setError(null)
            }}
          >
            Back to sign in
          </button>
        </form>
      )}

      <LiveAlert message={error} />
    </div>
  )
}
