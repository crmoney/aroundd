import { useState } from 'react'
import { Link } from 'react-router-dom'
import { PageMeta } from '../components/PageMeta'

type AboutTab = 'who-we-are' | 'our-values' | 'get-involved'

const TABS: { id: AboutTab; label: string }[] = [
  { id: 'who-we-are', label: 'Who we are' },
  { id: 'our-values', label: 'Our values' },
  { id: 'get-involved', label: 'Get involved' },
]

const VALUES = [
  {
    title: 'Curiosity',
    description:
      "We love browsing as much as finding. There's always another shelf, another crate, another recommendation.",
  },
  {
    title: 'Independence',
    description:
      'We believe independent bookstores and record shops deserve more attention than chains and algorithms.',
  },
  {
    title: 'Community',
    description:
      'The best finds come from other Attycans. We build tools that make it easy to share what you know.',
  },
  {
    title: 'Authenticity',
    description: 'Real reviews from real visits — no sponsored placements, no fake polish.',
  },
  {
    title: 'Discovery',
    description:
      "Some of the best shops are the ones you'd never find on your own. We want to help you find them.",
  },
  {
    title: 'Generosity',
    description: 'Sharing a good spot or a great find makes the whole community better.',
  },
] as const

export function AboutPage() {
  const [activeTab, setActiveTab] = useState<AboutTab>('who-we-are')

  return (
    <div className="about-page">
      <PageMeta
        title="About Attyc | Independent Bookstore & Record Store Reviews"
        description="Attyc helps Attycans discover great independent bookstores and record shops — and share what they find with each other."
        path="/about"
        image="/images/about-attyc-1.jpeg"
      />
      <section className="about-hero" aria-label="About Attyc">
        <div className="about-hero-overlay" aria-hidden="true" />
        <div className="about-hero-content">
          <h1>We believe every neighborhood has a hidden gem worth finding.</h1>
          <p className="lead">
            Attyc helps Attycans discover great independent bookstores and record shops — and share
            what they find with each other.
          </p>
        </div>
      </section>

      <nav className="about-tabs" aria-label="About sections">
        <div className="about-tabs-inner" role="tablist">
          {TABS.map((tab) => {
            const isActive = activeTab === tab.id

            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                id={`about-tab-${tab.id}`}
                aria-selected={isActive}
                aria-controls={`about-panel-${tab.id}`}
                className={isActive ? 'about-tab about-tab-active' : 'about-tab'}
                onClick={() => setActiveTab(tab.id)}
              >
                {tab.label}
              </button>
            )
          })}
        </div>
      </nav>

      <div className="about-page-body">
        {activeTab === 'who-we-are' ? (
          <section
            className="about-tab-panel"
            role="tabpanel"
            id="about-panel-who-we-are"
            aria-labelledby="about-tab-who-we-are"
          >
            <h2>Bookstores and record shops are better when you know where to look</h2>
            <p>
              Attyc started with a simple idea: the best book and record shops shouldn&apos;t be a
              matter of luck. Attycans are the people who plan trips around bookstores and record
              shops. We&apos;re building the go-to place to discover great stores, share honest
              reviews, and help each other find the next great haul — before they even drive over.
            </p>
            <p>
              <Link to="/our-story">Read our story</Link> from the founder.
            </p>

            <div className="about-photo-grid">
              <img
                src="/images/about-attyc-2.jpeg"
                alt=""
                className="about-photo-grid-main"
                loading="lazy"
              />
              <img src="/images/about-attyc-3.jpeg" alt="" loading="lazy" />
              <img src="/images/about-attyc-4.jpeg" alt="" loading="lazy" />
              <img src="/images/about-attyc-5.jpeg" alt="" loading="lazy" />
            </div>
          </section>
        ) : null}

        {activeTab === 'our-values' ? (
          <section
            className="about-tab-panel"
            role="tabpanel"
            id="about-panel-our-values"
            aria-labelledby="about-tab-our-values"
          >
            <div className="about-values-layout">
              <div className="about-values-copy">
                <h2>What we stand for</h2>
                <p className="about-values-intro">
                  Our values guide how we build Attyc and what we ask of this community.
                </p>

                <dl className="about-values-list">
                  {VALUES.map((value) => (
                    <div key={value.title} className="about-values-item">
                      <dt>{value.title}</dt>
                      <dd>{value.description}</dd>
                    </div>
                  ))}
                </dl>
              </div>

              <div className="about-values-photo-grid">
                <img src="/images/about-attyc-6.jpeg" alt="" loading="lazy" />
                <img src="/images/about-attyc-8.jpeg" alt="" loading="lazy" />
              </div>
            </div>
          </section>
        ) : null}

        {activeTab === 'get-involved' ? (
          <section
            className="about-tab-panel about-tab-panel-involved"
            role="tabpanel"
            id="about-panel-get-involved"
            aria-labelledby="about-tab-get-involved"
          >
            <div className="about-involved">
              <div className="about-involved-overlay" aria-hidden="true" />
              <div className="about-involved-content">
                <h2>Let&apos;s find some gems together</h2>
                <p className="about-involved-lead">
                  Ready to start exploring? Browse shops, add a favorite, or leave your first review.
                </p>
                <div className="form-actions about-involved-actions">
                  <Link to="/shops" className="button">
                    Find shops
                  </Link>
                  <Link to="/shops/add" className="button button-secondary about-involved-secondary">
                    Add a shop
                  </Link>
                </div>
              </div>
            </div>
          </section>
        ) : null}

        <section className="about-credits" aria-labelledby="about-credits-heading">
          <h2 id="about-credits-heading" className="about-credits-heading">
            Credits
          </h2>
          <p>
            Some shop listings include data from OpenStreetMap.{' '}
            <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">
              &copy; OpenStreetMap contributors
            </a>
            , available under the{' '}
            <a
              href="https://opendatacommons.org/licenses/odbl/"
              target="_blank"
              rel="noopener noreferrer"
            >
              Open Database License
            </a>
            .
          </p>
        </section>

        <p className="about-footer-note">
          Attyc is operated by Create Money LLC. Questions or feedback? Email us at{' '}
          <a href="mailto:hello@attyc.co">hello@attyc.co</a>.
        </p>
      </div>
    </div>
  )
}
