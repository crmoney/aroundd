import { Link } from 'react-router-dom'
import { PassportCoverCard } from '../PassportCoverCard'
import { Stamp } from '../Stamp'
import { useAuth } from '../../lib/auth'

const COLLAGE_STAMPS = [
  {
    shopId: '00000000-0000-4000-8000-000000000001',
    shopName: 'E. Shaver Booksellers',
    city: 'Savannah',
    shopType: 'bookstore' as const,
    date: '2026-03-14',
    size: 170,
    className: 'home-passport-collage-stamp-1',
  },
  {
    shopId: '00000000-0000-4000-8000-000000000004',
    shopName: 'Permanent Records',
    city: 'Los Angeles',
    shopType: 'record_store' as const,
    date: '2026-04-21',
    size: 150,
    className: 'home-passport-collage-stamp-2',
  },
  {
    shopId: '00000000-0000-4000-8000-000000000003',
    shopName: 'Counterpoint Records & Books',
    city: 'Los Angeles',
    shopType: 'books_records' as const,
    date: '2026-05-02',
    size: 165,
    className: 'home-passport-collage-stamp-3',
  },
  {
    shopId: '00000000-0000-4000-8000-000000000002',
    shopName: 'WORD',
    city: 'Brooklyn',
    shopType: 'bookstore' as const,
    date: '2026-01-08',
    size: 140,
    className: 'home-passport-collage-stamp-4',
  },
]

const STEPS = [
  {
    number: '01',
    title: 'Stamp it',
    description: 'Tap Been here on any shop page to log your visit and collect a stamp.',
  },
  {
    number: '02',
    title: 'Save it for later',
    description: 'Bookmark shops you want to visit with Want to go.',
  },
  {
    number: '03',
    title: 'Share it, or don\u2019t',
    description: 'Your passport is private — only you can see it, unless you choose to show someone.',
  },
]

export function HomePassportBand() {
  const { user } = useAuth()
  const ctaHref = user ? '/passport' : '/sign-in?mode=sign-up&redirect=%2Fpassport'

  return (
    <section className="home-section home-passport-band" aria-labelledby="home-passport-heading">
      <div className="site-container home-passport-band-inner">
        <div className="home-passport-copy">
          <h2 id="home-passport-heading" className="home-passport-heading">
            Collect a stamp for every shop you explore.
          </h2>
          <p className="home-passport-lead">
            Your Attyc passport is a private keepsake of the indie bookstores and record shops
            you&apos;ve browsed — a map of where you&apos;ve been, one stamp at a time.
          </p>

          <ol className="home-passport-steps">
            {STEPS.map((step) => (
              <li key={step.number} className="home-passport-step">
                <span className="home-passport-step-number">{step.number}</span>
                <div>
                  <h3>{step.title}</h3>
                  <p>{step.description}</p>
                </div>
              </li>
            ))}
          </ol>

          <Link to={ctaHref} className="button home-passport-cta">
            Start your passport
          </Link>
        </div>

        <div className="home-passport-collage-wrap" aria-hidden="true">
          <div className="home-passport-collage">
            <PassportCoverCard className="home-passport-collage-cover" />
            {COLLAGE_STAMPS.map((stamp) => (
              <div key={stamp.shopId} className={`home-passport-collage-stamp ${stamp.className}`}>
                <Stamp
                  shopId={stamp.shopId}
                  shopName={stamp.shopName}
                  city={stamp.city}
                  shopType={stamp.shopType}
                  date={stamp.date}
                  size={stamp.size}
                />
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}
