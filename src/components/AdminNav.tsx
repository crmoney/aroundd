import { NavLink } from 'react-router-dom'

const linkClassName = ({ isActive }: { isActive: boolean }) =>
  isActive ? 'admin-nav-link admin-nav-link-active' : 'admin-nav-link'

export function AdminNav() {
  return (
    <nav className="admin-nav" aria-label="Admin sections">
      <NavLink to="/admin/quick-add" className={linkClassName}>
        Quick add
      </NavLink>
      <NavLink to="/admin/review" className={linkClassName}>
        Review
      </NavLink>
      <NavLink to="/admin/sources" className={linkClassName}>
        Sources
      </NavLink>
      <NavLink to="/admin/places" className={linkClassName}>
        Places
      </NavLink>
      <NavLink to="/admin/events" className={linkClassName}>
        Events
      </NavLink>
      <NavLink to="/admin/happy-hours" className={linkClassName}>
        Happy hours
      </NavLink>
      <NavLink to="/admin/groups" className={linkClassName}>
        Groups
      </NavLink>
      <NavLink to="/admin/news" className={linkClassName}>
        News
      </NavLink>
      <NavLink to="/admin/guides" className={linkClassName}>
        Guides
      </NavLink>
    </nav>
  )
}
