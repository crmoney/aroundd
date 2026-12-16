import { Outlet, useLocation } from 'react-router-dom'
import { Footer } from './Footer'
import { Navigation } from './Navigation'
import { SkipLink } from './SkipLink'

export function Layout() {
  const { pathname } = useLocation()
  const isHome = pathname === '/'
  const isAbout = pathname === '/about'
  const isEdgeToEdge = isHome || isAbout

  return (
    <div className="app-layout">
      <SkipLink />
      <Navigation />
      <main
        id="main-content"
        className={isEdgeToEdge ? 'main-content main-content-home' : 'main-content'}
      >
        <Outlet />
      </main>
      <Footer />
    </div>
  )
}
