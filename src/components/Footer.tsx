import { Link, NavLink } from 'react-router-dom'
import { townLabel } from '../lib/towns'
import { useLiveTowns } from '../lib/useLiveTowns'

const footerLinkClassName = ({ isActive }: { isActive: boolean }) =>
  isActive ? 'footer-link footer-link-active' : 'footer-link'

export function Footer() {
  const { towns } = useLiveTowns()

  return (
    <footer className="site-footer">
      <div className="site-container site-footer-inner">
        <div className="site-footer-top">
          <div className="site-footer-brand">
            <Link to="/" className="site-footer-logo-link">
              aroundd
            </Link>
            <p className="site-footer-tagline">
              What&apos;s happening, where to go, and how to find your people.
            </p>
          </div>

          <div className="site-footer-links">
            <div className="site-footer-column">
              <h2 className="site-footer-heading">Towns</h2>
              <ul className="site-footer-list">
                {towns.map((town) => (
                  <li key={town.slug}>
                    <NavLink to={`/${town.slug}`} className={footerLinkClassName}>
                      {townLabel(town)}
                    </NavLink>
                  </li>
                ))}
                <li>
                  <NavLink to="/events" className={footerLinkClassName}>
                    Events
                  </NavLink>
                </li>
              </ul>
            </div>

            <div className="site-footer-column">
              <h2 className="site-footer-heading">Legal</h2>
              <ul className="site-footer-list">
                <li>
                  <NavLink to="/privacy" className={footerLinkClassName}>
                    Privacy Policy
                  </NavLink>
                </li>
                <li>
                  <NavLink to="/terms" className={footerLinkClassName}>
                    Terms of Service
                  </NavLink>
                </li>
                <li>
                  <NavLink to="/accessibility" className={footerLinkClassName}>
                    Accessibility
                  </NavLink>
                </li>
              </ul>
            </div>
          </div>
        </div>

        <p className="site-footer-copyright">
          &copy; 2026 Create Money LLC, doing business as aroundd. All rights reserved.
        </p>
      </div>
    </footer>
  )
}
