import { useEffect } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { AuthPrompt } from '../components/AuthPrompt'
import { LiveStatus } from '../components/LiveMessage'
import { PageMeta } from '../components/PageMeta'
import { useAuth } from '../lib/auth'

export function SignInPage() {
  const { user, loading } = useAuth()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const redirect = searchParams.get('redirect') ?? '/'

  useEffect(() => {
    if (!loading && user) {
      navigate(redirect, { replace: true })
    }
  }, [user, loading, navigate, redirect])

  if (loading) {
    return (
      <section className="page">
        <LiveStatus message="Checking sign-in status…" />
      </section>
    )
  }

  if (user) {
    return (
      <section className="page">
        <LiveStatus message="Redirecting…" />
      </section>
    )
  }

  return (
    <section className="page">
      <PageMeta
        title="Sign in | aroundd"
        description="Admin sign-in for aroundd."
        path="/sign-in"
        noIndex
      />
      <Link to="/" className="back-link">
        Home
      </Link>
      <AuthPrompt title="Sign in" description="Sign in to the admin account." />
    </section>
  )
}
