import { NavLink } from 'react-router-dom'

const linkClassName = ({ isActive }: { isActive: boolean }) =>
  isActive ? 'admin-nav-link admin-nav-link-active' : 'admin-nav-link'

export function AdminNav() {
  return (
    <nav className="admin-nav" aria-label="Admin sections">
      <NavLink to="/admin/closures" className={linkClassName}>
        Closure reports
      </NavLink>
      <NavLink to="/admin/events" className={linkClassName}>
        Events
      </NavLink>
      <NavLink to="/admin/weekly-post" className={linkClassName}>
        Weekly post
      </NavLink>
      <NavLink to="/admin/event-sources" className={linkClassName}>
        Event sources
      </NavLink>
      <NavLink to="/admin/reports" className={linkClassName}>
        Content reports
      </NavLink>
      <NavLink to="/admin/flagged-images" className={linkClassName}>
        Flagged images
      </NavLink>
    </nav>
  )
}
