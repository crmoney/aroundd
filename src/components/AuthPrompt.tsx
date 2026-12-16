import { useRef, useState } from 'react'
import { Turnstile, type TurnstileInstance } from '@marsidev/react-turnstile'
import { formatAuthError } from '../lib/authErrors'
import { trackSignUp } from '../lib/analytics'
import { supabase } from '../lib/supabase'
import { LiveAlert } from './LiveMessage'

const TURNSTILE_SITE_KEY = '0x4AAAAAAErqYpmxesiTFYKz'
const PENDING_SIGN_UP_KEY = 'attyc_pending_sign_up'
const PASSWORD_RESET_REDIRECT = 'https://attyc.co/reset-password'

type AuthMode = 'sign-in' | 'sign-up' | 'forgot-password' | 'confirmation-pending'

type AuthPromptProps = {
  title?: string
  description?: string
  initialMode?: AuthMode
}

export function AuthPrompt({
  title = 'Sign in to continue',
  description = 'You need an account to add a review.',
  initialMode = 'sign-in',
}: AuthPromptProps) {
  const turnstileRef = useRef<TurnstileInstance>(null)
  const [mode, setMode] = useState<AuthMode>(initialMode)
  const [email, setEmail] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [password, setPassword] = useState('')
  const [captchaToken, setCaptchaToken] = useState<string | null>(null)
  const [captchaError, setCaptchaError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  function resetCaptcha() {
    setCaptchaToken(null)
    turnstileRef.current?.reset()
  }

  function switchMode(nextMode: AuthMode) {
    setMode(nextMode)
    setError(null)
    setMessage(null)
    setCaptchaError(null)
    setCaptchaToken(null)
    if (nextMode !== 'sign-up' && nextMode !== 'confirmation-pending') {
      setDisplayName('')
    }
    if (nextMode === 'sign-in') {
      setPassword('')
    }
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    setSubmitting(true)
    setError(null)
    setMessage(null)
    let captchaAttempted = false

    try {
      if (mode === 'forgot-password') {
        const trimmedEmail = email.trim()
        if (!trimmedEmail) {
          throw new Error('Email is required')
        }
        if (!captchaToken) {
          throw new Error('Please complete the verification challenge.')
        }

        captchaAttempted = true
        const { error: resetError } = await supabase.auth.resetPasswordForEmail(trimmedEmail, {
          redirectTo: PASSWORD_RESET_REDIRECT,
          captchaToken,
        })
        if (resetError) throw resetError
        setMessage("If an account exists for that email, we've sent a password reset link.")
      } else if (mode === 'sign-in') {
        if (!captchaToken) {
          throw new Error('Please complete the verification challenge.')
        }

        captchaAttempted = true
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email,
          password,
          options: { captchaToken },
        })
        if (signInError) throw signInError
      } else {
        const trimmedName = displayName.trim()
        if (!trimmedName) {
          throw new Error('Display name is required')
        }
        if (!captchaToken) {
          throw new Error('Please complete the verification challenge.')
        }

        captchaAttempted = true
        const { data, error: signUpError } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: { display_name: trimmedName },
            captchaToken,
          },
        })
        if (signUpError) throw signUpError

        if (data.user?.identities?.length === 0) {
          throw new Error('An account with this email already exists. Try signing in instead.')
        }

        if (!data.user) {
          throw new Error('Could not create account. Please try again.')
        }

        if (!data.session) {
          sessionStorage.setItem(PENDING_SIGN_UP_KEY, email)
          setPassword('')
          setDisplayName('')
          setCaptchaToken(null)
          setMode('confirmation-pending')
        } else {
          trackSignUp()
        }
      }
    } catch (err) {
      setError(formatAuthError(err))
      if (
        (mode === 'sign-up' || mode === 'sign-in' || mode === 'forgot-password') &&
        captchaAttempted
      ) {
        resetCaptcha()
        setCaptchaError('Verification expired or failed. Please complete the challenge again.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  if (mode === 'confirmation-pending') {
    return (
      <div className="auth-prompt">
        <div className="form-success-panel auth-confirmation-panel">
          <h2>Check your email</h2>
          <p>
            We sent a confirmation link to <strong>{email}</strong>. Click it to activate your
            account, then sign in.
          </p>
          <button type="button" className="button" onClick={() => switchMode('sign-in')}>
            Back to sign in
          </button>
        </div>
      </div>
    )
  }

  const heading =
    mode === 'forgot-password'
      ? 'Reset your password'
      : mode === 'sign-up'
        ? 'Create account'
        : title

  const helperText =
    mode === 'forgot-password'
      ? 'Enter your email and we will send you a link to choose a new password.'
      : description

  return (
    <div className="auth-prompt">
      <h2>{heading}</h2>
      <p className="form-help">{helperText}</p>

      <form className="stack-form" onSubmit={handleSubmit}>
        <label className="field">
          <span>Email</span>
          <input
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </label>

        {mode === 'sign-up' ? (
          <label className="field">
            <span>Display name</span>
            <input
              type="text"
              autoComplete="nickname"
              required
              maxLength={80}
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
              placeholder="How others will see you on Attyc"
            />
            <span className="form-help">
              This name will be shown on your reviews and comments — feel free to use a nickname
              instead of your real name.
            </span>
          </label>
        ) : null}

        {mode === 'sign-in' ? (
          <div className="password-field-group">
            <label className="field">
              <span>Password</span>
              <input
                type="password"
                autoComplete="current-password"
                required
                minLength={6}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </label>
            <button
              type="button"
              className="text-button auth-forgot-password"
              onClick={() => switchMode('forgot-password')}
            >
              Forgot password?
            </button>
          </div>
        ) : null}

        {mode === 'sign-up' ? (
          <label className="field">
            <span>Password</span>
            <input
              type="password"
              autoComplete="new-password"
              required
              minLength={6}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </label>
        ) : null}

        <LiveAlert message={error} />
        {message ? <p className="form-success">{message}</p> : null}

        {mode === 'forgot-password' ? (
          <div className="auth-turnstile">
            <Turnstile
              ref={turnstileRef}
              siteKey={TURNSTILE_SITE_KEY}
              onSuccess={(token) => {
                setCaptchaToken(token)
                setCaptchaError(null)
              }}
              onError={() => {
                setCaptchaToken(null)
                setCaptchaError(
                  'Verification could not load. Please refresh the page and try again.',
                )
              }}
              onExpire={() => {
                setCaptchaToken(null)
                setCaptchaError('Verification expired. Please complete the challenge again.')
              }}
            />
            <LiveAlert message={captchaError} />
          </div>
        ) : null}

        {mode === 'sign-in' ? (
          <div className="auth-turnstile">
            <Turnstile
              ref={turnstileRef}
              siteKey={TURNSTILE_SITE_KEY}
              onSuccess={(token) => {
                setCaptchaToken(token)
                setCaptchaError(null)
              }}
              onError={() => {
                setCaptchaToken(null)
                setCaptchaError(
                  'Verification could not load. Please refresh the page and try again.',
                )
              }}
              onExpire={() => {
                setCaptchaToken(null)
                setCaptchaError('Verification expired. Please complete the challenge again.')
              }}
            />
            <LiveAlert message={captchaError} />
          </div>
        ) : null}

        {mode === 'sign-up' ? (
          <div className="auth-turnstile">
            <Turnstile
              ref={turnstileRef}
              siteKey={TURNSTILE_SITE_KEY}
              onSuccess={(token) => {
                setCaptchaToken(token)
                setCaptchaError(null)
              }}
              onError={() => {
                setCaptchaToken(null)
                setCaptchaError(
                  'Verification could not load. Please refresh the page and try again.',
                )
              }}
              onExpire={() => {
                setCaptchaToken(null)
                setCaptchaError('Verification expired. Please complete the challenge again.')
              }}
            />
            <LiveAlert message={captchaError} />
          </div>
        ) : null}

        <button
          type="submit"
          className="button"
          disabled={
            submitting ||
            ((mode === 'sign-up' || mode === 'sign-in' || mode === 'forgot-password') &&
              !captchaToken)
          }
        >
          {submitting
            ? 'Please wait…'
            : mode === 'forgot-password'
              ? 'Send reset link'
              : mode === 'sign-in'
                ? 'Sign in'
                : 'Create account'}
        </button>
      </form>

      {mode === 'forgot-password' ? (
        <button type="button" className="text-button" onClick={() => switchMode('sign-in')}>
          Back to sign in
        </button>
      ) : (
        <button
          type="button"
          className="text-button"
          onClick={() => switchMode(mode === 'sign-in' ? 'sign-up' : 'sign-in')}
        >
          {mode === 'sign-in'
            ? 'Need an account? Sign up'
            : 'Already have an account? Sign in'}
        </button>
      )}
    </div>
  )
}
