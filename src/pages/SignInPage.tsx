import { useEffect } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { AuthPrompt } from '../components/AuthPrompt'
import { LiveStatus } from '../components/LiveMessage'
import { useAuth } from '../lib/auth'

export function SignInPage() {
  const { user, loading } = useAuth()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const redirect = searchParams.get('redirect') ?? '/shops'
  const initialMode = searchParams.get('mode') === 'sign-up' ? 'sign-up' : 'sign-in'

  useEffect(() => {
    if (!loading && user) {
      navigate(redirect, { replace: true })
    }
  }, [user, loading, navigate, redirect])

  if (loading) {
    return (
      <section className="page sign-in-page">
        <LiveStatus message="Checking sign-in status…" />
      </section>
    )
  }

  if (user) {
    return (
      <section className="page sign-in-page">
        <LiveStatus message="Redirecting…" />
      </section>
    )
  }

  return (
    <section className="page sign-in-page">
      <Link to="/" className="back-link">
        &larr; Back home
      </Link>
      <AuthPrompt
        title="Sign in to Attyc"
        description="Sign in or create an account to add shops and reviews."
        initialMode={initialMode}
      />
    </section>
  )
}
