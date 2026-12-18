import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { AdminGate } from '../components/AdminGate'
import { AdminNav } from '../components/AdminNav'
import { PageMeta } from '../components/PageMeta'
import { countPendingReview } from '../lib/reviewQueue'

export function AdminDashboardPage() {
  return (
    <AdminGate>
      <Dashboard />
    </AdminGate>
  )
}

function Dashboard() {
  const [pending, setPending] = useState<number | null>(null)

  useEffect(() => {
    let cancelled = false
    countPendingReview()
      .then((count) => {
        if (!cancelled) setPending(count)
      })
      .catch((err) => {
        console.error('Failed to count pending review items:', err)
      })
    return () => {
      cancelled = true
    }
  }, [])

  return (
    <section className="page">
      <PageMeta title="Admin | aroundd" description="aroundd admin." path="/admin" noIndex />
      <h1>Admin</h1>
      <p className="lead">Add something from a link, pasted text, or a screenshot, or open a section below.</p>
      <p className="form-actions">
        <Link to="/admin/quick-add" className="button">
          Quick add
        </Link>
        <Link to="/admin/review" className="button button-secondary">
          Review queue
          {pending ? (
            <span className="badge admin-nav-count" aria-label={`${pending} waiting`}>
              {pending}
            </span>
          ) : null}
        </Link>
      </p>
      {pending ? (
        <p className="hub-meta">
          {pending} new {pending === 1 ? 'item is' : 'events and news items are'} waiting for review.
        </p>
      ) : null}
      <AdminNav />
    </section>
  )
}
