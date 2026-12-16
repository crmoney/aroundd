import { Link, NavLink } from 'react-router-dom'

const footerLinkClassName = ({ isActive }: { isActive: boolean }) =>
  isActive ? 'footer-link footer-link-active' : 'footer-link'

export function Footer() {
  return (
    <footer className="site-footer">
      <div className="site-container site-footer-inner">
        <div className="site-footer-top">
          <div className="site-footer-brand">
            <Link to="/" className="site-footer-logo-link">
              <img src="/attyc logo.png" alt="Attyc" className="brand-logo" />
            </Link>
            <p className="site-footer-tagline">Browse better.</p>
          </div>

          <div className="site-footer-links">
            <div className="site-footer-column">
              <h2 className="site-footer-heading">Explore</h2>
              <ul className="site-footer-list">
                <li>
                  <NavLink to="/" end className={footerLinkClassName}>
                    Home
                  </NavLink>
                </li>
                <li>
                  <NavLink to="/shops" className={footerLinkClassName}>
                    Shops
                  </NavLink>
                </li>
                <li>
                  <NavLink to="/events" className={footerLinkClassName}>
                    Events
                  </NavLink>
                </li>
                <li>
                  <NavLink to="/shops/add" className={footerLinkClassName}>
                    Add a shop
                  </NavLink>
                </li>
                <li>
                  <NavLink to="/about" className={footerLinkClassName}>
                    About Us
                  </NavLink>
                </li>
                <li>
                  <NavLink to="/methodology" className={footerLinkClassName}>
                    How ratings work
                  </NavLink>
                </li>
                <li>
                  <NavLink to="/blog" className={footerLinkClassName}>
                    Blog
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
          &copy; 2026 Attyc (a Division of Create Money LLC). All rights reserved.
        </p>
      </div>
    </footer>
  )
}
