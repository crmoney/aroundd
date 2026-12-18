import type { ReactNode } from 'react'
import { LiveStatus } from './LiveMessage'
import { isAdminEmail } from '../lib/admin'
import { useAuth } from '../lib/auth'

export function AdminGate({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth()

  if (loading) {
    return (
      <section className="page">
        <LiveStatus message="Checking sign-in…" />
      </section>
    )
  }

  if (!isAdminEmail(user?.email)) {
    return (
      <section className="page">
        <h1>Not authorized</h1>
        <p className="lead">You do not have access to this page.</p>
      </section>
    )
  }

  return children
}
