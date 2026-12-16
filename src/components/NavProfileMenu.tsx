import { useEffect, useId, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'

type NavProfileMenuProps = {
  userId: string
  onNavigate: () => void
  onSignOut: () => void
  /** Mobile drawer: expand into plain links instead of a dropdown. */
  variant?: 'dropdown' | 'drawer'
}

export function NavProfileMenu({
  userId,
  onNavigate,
  onSignOut,
  variant = 'dropdown',
}: NavProfileMenuProps) {
  const [open, setOpen] = useState(false)
  const menuId = useId()
  const containerRef = useRef<HTMLDivElement>(null)
  const { pathname } = useLocation()

  useEffect(() => {
    setOpen(false)
  }, [pathname])

  useEffect(() => {
    if (!open || variant !== 'dropdown') return

    function handlePointerDown(event: MouseEvent) {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpen(false)
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false)
    }

    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open, variant])

  const profilePath = `/profile/${userId}`

  if (variant === 'drawer') {
    return (
      <div className="nav-profile-drawer-links">
        <Link to={profilePath} className="nav-link" onClick={onNavigate}>
          My Profile
        </Link>
        <Link to="/feed" className="nav-link" onClick={onNavigate}>
          Feed
        </Link>
        <Link to="/feed/new" className="nav-link" onClick={onNavigate}>
          New post
        </Link>
        <button type="button" className="nav-sign-out-button" onClick={onSignOut}>
          Sign out
        </button>
      </div>
    )
  }

  return (
    <div className="nav-profile-menu" ref={containerRef}>
      <button
        type="button"
        className="nav-profile-menu-trigger"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((value) => !value)}
      >
        My Profile
        <span className="nav-profile-menu-chevron" aria-hidden="true">
          ▾
        </span>
      </button>
      {open ? (
        <ul id={menuId} className="nav-profile-menu-panel" role="menu">
          <li role="none">
            <Link
              to={profilePath}
              className="nav-profile-menu-item"
              role="menuitem"
              onClick={() => {
                setOpen(false)
                onNavigate()
              }}
            >
              Profile
            </Link>
          </li>
          <li role="none">
            <Link
              to="/feed"
              className="nav-profile-menu-item"
              role="menuitem"
              onClick={() => {
                setOpen(false)
                onNavigate()
              }}
            >
              Feed
            </Link>
          </li>
          <li role="none">
            <Link
              to="/feed/new"
              className="nav-profile-menu-item"
              role="menuitem"
              onClick={() => {
                setOpen(false)
                onNavigate()
              }}
            >
              New post
            </Link>
          </li>
          <li role="none">
            <button
              type="button"
              className="nav-profile-menu-item nav-profile-menu-sign-out"
              role="menuitem"
              onClick={() => {
                setOpen(false)
                onSignOut()
              }}
            >
              Sign out
            </button>
          </li>
        </ul>
      ) : null}
    </div>
  )
}
