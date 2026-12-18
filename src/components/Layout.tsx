import { Outlet } from 'react-router-dom'
import { Footer } from './Footer'
import { Navigation } from './Navigation'
import { SkipLink } from './SkipLink'

export function Layout() {
  return (
    <div className="app-layout">
      <SkipLink />
      <Navigation />
      <main id="main-content" className="main-content">
        <Outlet />
      </main>
      <Footer />
    </div>
  )
}
