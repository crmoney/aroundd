import { NavLink } from 'react-router-dom'

const linkClassName = ({ isActive }: { isActive: boolean }) =>
  isActive ? 'admin-nav-link admin-nav-link-active' : 'admin-nav-link'

export function AdminNav() {
  return (
    <nav className="admin-nav" aria-label="Admin sections">
      <NavLink to="/admin/events" className={linkClassName}>
        Events
      </NavLink>
      <NavLink to="/admin/event-sources" className={linkClassName}>
        Event sources
      </NavLink>
    </nav>
  )
}
