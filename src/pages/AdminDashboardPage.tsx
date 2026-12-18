import { Link } from 'react-router-dom'
import { AdminGate } from '../components/AdminGate'
import { AdminNav } from '../components/AdminNav'
import { PageMeta } from '../components/PageMeta'

export function AdminDashboardPage() {
  return (
    <AdminGate>
      <section className="page">
        <PageMeta title="Admin | aroundd" description="aroundd admin." path="/admin" noIndex />
        <h1>Admin</h1>
        <p className="lead">Add something from a link, pasted text, or a screenshot, or open a section below.</p>
        <p>
          <Link to="/admin/quick-add" className="button">
            Quick add
          </Link>
        </p>
        <AdminNav />
      </section>
    </AdminGate>
  )
}
