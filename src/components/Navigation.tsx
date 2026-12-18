import { useEffect, useState } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { isAdminEmail } from '../lib/admin'
import { useAuth } from '../lib/auth'
import { useLiveTowns } from '../lib/useLiveTowns'

const linkClassName = ({ isActive }: { isActive: boolean }) =>
  isActive ? 'nav-link nav-link-active' : 'nav-link'

export function Navigation() {
  const { user, loading, signOut } = useAuth()
  const [menuOpen, setMenuOpen] = useState(false)
  const { pathname } = useLocation()
  const isAdmin = isAdminEmail(user?.email)
  const { towns } = useLiveTowns()

  const [menuPath, setMenuPath] = useState(pathname)
  if (menuPath !== pathname) {
    setMenuPath(pathname)
    setMenuOpen(false)
  }

  useEffect(() => {
    if (!menuOpen) return

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setMenuOpen(false)
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [menuOpen])

  async function handleSignOut() {
    setMenuOpen(false)
    await signOut()
  }

  const closeMenu = () => setMenuOpen(false)

  return (
    <nav className={`navigation ${menuOpen ? 'navigation-open' : ''}`}>
      <NavLink to="/" className="brand" onClick={closeMenu}>
        aroundd
      </NavLink>

      <button
        type="button"
        className="nav-menu-toggle"
        aria-expanded={menuOpen}
        aria-controls="site-nav-menu"
        onClick={() => setMenuOpen((open) => !open)}
      >
        <span className="visually-hidden">{menuOpen ? 'Close menu' : 'Open menu'}</span>
        <span className="nav-menu-toggle-bar" aria-hidden="true" />
        <span className="nav-menu-toggle-bar" aria-hidden="true" />
        <span className="nav-menu-toggle-bar" aria-hidden="true" />
      </button>

      <div id="site-nav-menu" className="nav-links">
        {towns.map((town) => (
          <NavLink key={town.slug} to={`/${town.slug}`} className={linkClassName} onClick={closeMenu}>
            {town.name}
          </NavLink>
        ))}
        <NavLink to="/events" className={linkClassName} onClick={closeMenu}>
          Events
        </NavLink>
        {isAdmin ? (
          <>
            <NavLink to="/places/add" className={linkClassName} onClick={closeMenu}>
              Add a place
            </NavLink>
            <NavLink to="/admin" className={linkClassName} onClick={closeMenu}>
              Admin
            </NavLink>
          </>
        ) : null}

        {!loading && user ? (
          <button type="button" className="button button-secondary" onClick={handleSignOut}>
            Sign out
          </button>
        ) : !loading ? (
          <NavLink to="/sign-in" className="button button-secondary" onClick={closeMenu}>
            Sign in
          </NavLink>
        ) : null}
      </div>
    </nav>
  )
}
