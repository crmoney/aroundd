import { AdminGate } from '../components/AdminGate'
import { AdminNav } from '../components/AdminNav'
import { PageMeta } from '../components/PageMeta'

export function AdminDashboardPage() {
  return (
    <AdminGate>
      <section className="page">
        <PageMeta title="Admin | aroundd" description="aroundd admin." path="/admin" noIndex />
        <h1>Admin</h1>
        <p className="lead">Places, events, happy hours, groups, news, and guides.</p>
        <AdminNav />
      </section>
    </AdminGate>
  )
}
