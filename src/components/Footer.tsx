import { Link, NavLink } from 'react-router-dom'
import { TOWNS } from '../lib/towns'

const footerLinkClassName = ({ isActive }: { isActive: boolean }) =>
  isActive ? 'footer-link footer-link-active' : 'footer-link'

export function Footer() {
  return (
    <footer className="site-footer">
      <div className="site-container site-footer-inner">
        <div className="site-footer-top">
          <div className="site-footer-brand">
            <Link to="/" className="site-footer-logo-link">
              aroundd
            </Link>
            <p className="site-footer-tagline">Places and events, town by town.</p>
          </div>

          <div className="site-footer-links">
            <div className="site-footer-column">
              <h2 className="site-footer-heading">Towns</h2>
              <ul className="site-footer-list">
                {TOWNS.map((town) => (
                  <li key={town.slug}>
                    <NavLink to={`/${town.slug}`} className={footerLinkClassName}>
                      {town.label}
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
