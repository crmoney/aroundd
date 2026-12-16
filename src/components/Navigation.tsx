import { useEffect, useState } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { NotificationBell } from './NotificationBell'
import { NavProfileMenu } from './NavProfileMenu'

const linkClassName = ({ isActive }: { isActive: boolean }) =>
  isActive ? 'nav-link nav-link-active' : 'nav-link'

export function Navigation() {
  const { user, loading, signOut } = useAuth()
  const [menuOpen, setMenuOpen] = useState(false)
  const { pathname } = useLocation()

  useEffect(() => {
    setMenuOpen(false)
  }, [pathname])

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
        <img src="/attyc logo.png" alt="Attyc" className="brand-logo" />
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
        <NavLink to="/shops" className={linkClassName} onClick={closeMenu}>
          Shops
        </NavLink>
        <NavLink to="/events" className={linkClassName} onClick={closeMenu}>
          Events
        </NavLink>
        {!loading && user ? (
          <NavLink to="/passport" className={linkClassName} onClick={closeMenu}>
            Passport
          </NavLink>
        ) : null}

        {!loading && user ? (
          <>
            <div className="nav-account-cluster nav-account-cluster--desktop">
              <NotificationBell />
              <NavProfileMenu
                userId={user.id}
                onNavigate={closeMenu}
                onSignOut={handleSignOut}
              />
            </div>
            <div className="nav-account-cluster nav-account-cluster--mobile">
              <NotificationBell />
              <NavProfileMenu
                userId={user.id}
                variant="drawer"
                onNavigate={closeMenu}
                onSignOut={handleSignOut}
              />
            </div>
          </>
        ) : !loading ? (
          <div className="nav-auth-buttons">
            <NavLink to="/sign-in" className="button button-secondary" onClick={closeMenu}>
              Sign in
            </NavLink>
            <NavLink to="/sign-in?mode=sign-up" className="button" onClick={closeMenu}>
              Join free
            </NavLink>
          </div>
        ) : null}
      </div>
    </nav>
  )
}
