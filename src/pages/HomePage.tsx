import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Carousel, type CarouselControlsApi } from '../components/Carousel'
import { HomeAddShopBand } from '../components/home/HomeAddShopBand'
import { HomeAuthorsFollowBand } from '../components/home/HomeAuthorsFollowBand'
import { HomeEventsBand } from '../components/home/HomeEventsBand'
import { HomeCityStrip } from '../components/home/HomeCityStrip'
import { HomeFavoriteCard } from '../components/home/HomeFavoriteCard'
import { HomeHeroPhoto } from '../components/home/HomeHeroPhoto'
import { HomePassportBand } from '../components/home/HomePassportBand'
import { HomeRatingsBand } from '../components/home/HomeRatingsBand'
import { PageMeta } from '../components/PageMeta'
import { ShopsMap } from '../components/ShopsMap'
import { LiveAlert } from '../components/LiveMessage'
import {
  buildCityShopsUrl,
  getHomepageData,
  shouldShowCityStrip,
  shouldShowHomeFavorites,
  shouldShowPopularCities,
  type HomepageData,
} from '../lib/homepage'
import { authorPagePathForSearchName } from '../lib/authorEvents'
import { searchUpcomingEventsByPerson } from '../lib/events'
import { sanitizeUserFilterText } from '../lib/postgrestFilter'
import { DEFAULT_DESCRIPTION, DEFAULT_TITLE } from '../lib/site'
import type { ShopEventWithShop } from '../lib/eventTypes'

const SCORE_ROTATIONS = [-8, 6, -4, 8, -6, 4]
function SearchIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className ?? 'home-hero-search-icon'}
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <circle cx="11" cy="11" r="7" />
      <path d="M20 20 L16 16" />
    </svg>
  )
}

export function HomePage() {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const [searchTerm, setSearchTerm] = useState('')
  const [homepageData, setHomepageData] = useState<HomepageData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [accountDeletedMessage, setAccountDeletedMessage] = useState(false)
  const [favoritesCarouselControls, setFavoritesCarouselControls] =
    useState<CarouselControlsApi | null>(null)
  const [personEventMatches, setPersonEventMatches] = useState<ShopEventWithShop[]>([])
  const [searchFocused, setSearchFocused] = useState(false)

  const sanitizedSearch = useMemo(() => sanitizeUserFilterText(searchTerm), [searchTerm])

  useEffect(() => {
    if (searchParams.get('accountDeleted') === '1') {
      setAccountDeletedMessage(true)
      setSearchParams(
        (current) => {
          const next = new URLSearchParams(current)
          next.delete('accountDeleted')
          return next
        },
        { replace: true },
      )
    }
  }, [searchParams, setSearchParams])

  useEffect(() => {
    let cancelled = false

    getHomepageData()
      .then((data) => {
        if (!cancelled) setHomepageData(data)
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load homepage')
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (sanitizedSearch.length < 2) {
      setPersonEventMatches([])
      return
    }
    let cancelled = false
    searchUpcomingEventsByPerson(sanitizedSearch, 5)
      .then((rows) => {
        if (!cancelled) setPersonEventMatches(rows)
      })
      .catch(() => {
        if (!cancelled) setPersonEventMatches([])
      })
    return () => {
      cancelled = true
    }
  }, [sanitizedSearch])

  function handleHeroSearch(event: React.FormEvent) {
    event.preventDefault()
    const query = searchTerm.trim()
    navigate(query ? `/shops?q=${encodeURIComponent(query)}` : '/shops')
  }

  const showPopular =
    homepageData != null && shouldShowPopularCities(homepageData.popularCities)
  const showCityStrip =
    homepageData != null && shouldShowCityStrip(homepageData.stripCities)
  const showFavorites =
    homepageData != null && shouldShowHomeFavorites(homepageData.favorites)

  return (
    <div className="home-page">
      <PageMeta
        title={DEFAULT_TITLE}
        description={DEFAULT_DESCRIPTION}
        path="/"
        image="/images/attyc-home-page.jpg"
      />

      {accountDeletedMessage ? (
        <div className="site-container home-page-banner">
          <p className="form-success" role="status">
            Your account has been deleted.
          </p>
        </div>
      ) : null}

      <section className="home-hero" aria-label="Discover bookstores and record shops">
        <div className="site-container home-hero-inner">
          <div className="home-hero-copy">
            <h1>
              Find the bookstores &amp; record shops worth <em>the trip.</em>
            </h1>
            <p className="home-hero-lead">
              Independent bookstores and record shops, and every reading, signing and listening party
              happening at them. Follow an author and we&apos;ll email you when they&apos;re coming
              to town.
            </p>

            <form className="home-hero-search" onSubmit={handleHeroSearch}>
              <SearchIcon />
              <label className="visually-hidden" htmlFor="home-search">
                Search a city, shop or author
              </label>
              <input
                id="home-search"
                type="search"
                value={searchTerm}
                onChange={(event) => setSearchTerm(event.target.value)}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => window.setTimeout(() => setSearchFocused(false), 150)}
                placeholder="Search a city, shop or author"
              />
              <button
                type="submit"
                className="button home-hero-search-submit"
                aria-label="Search"
              >
                <span className="home-hero-search-submit-label">Search</span>
                <SearchIcon className="home-hero-search-submit-icon" />
              </button>
            </form>

            <p className="home-hero-events-link-wrap">
              <Link to="/events" className="home-hero-events-link">
                What&apos;s on this week &rarr;
              </Link>
            </p>

            {searchFocused && personEventMatches.length > 0 && sanitizedSearch.length >= 2 ? (
              <div className="home-hero-search-suggestions" role="listbox">
                <p className="home-hero-search-suggestions-label">
                  Events with {sanitizedSearch}
                </p>
                <ul>
                  {personEventMatches.map((event) => (
                    <li key={event.id}>
                      <Link to={`/events/${event.id}`} role="option">
                        {event.title} · {event.shop.name}
                      </Link>
                    </li>
                  ))}
                </ul>
                <Link
                  to={authorPagePathForSearchName(sanitizedSearch)}
                  className="home-hero-search-suggestions-all"
                >
                  {sanitizedSearch}&apos;s author page
                </Link>
                <Link
                  to={`/events?person=${encodeURIComponent(sanitizedSearch)}`}
                  className="home-hero-search-suggestions-all"
                >
                  See all matching events
                </Link>
              </div>
            ) : null}

            <div className="home-hero-photo-slot home-hero-photo-slot--inline" aria-hidden="true">
              <HomeHeroPhoto />
            </div>

            {showPopular ? (
              <div className="home-hero-popular">
                <span>Popular:</span>
                {homepageData!.popularCities.map((entry, index) => (
                  <span key={entry.city} className="home-hero-popular-item">
                    {index > 0 ? <span className="home-hero-popular-sep" aria-hidden="true">·</span> : null}
                    <Link to={buildCityShopsUrl(entry.city)} className="home-hero-popular-link">
                      {entry.city}
                    </Link>
                  </span>
                ))}
              </div>
            ) : null}
          </div>

          <div className="home-hero-photo-slot home-hero-photo-slot--side">
            <HomeHeroPhoto />
          </div>
        </div>
      </section>

      {showCityStrip ? <HomeCityStrip cities={homepageData!.stripCities} /> : null}

      {!loading && homepageData ? (
        <HomeEventsBand
          events={homepageData.upcomingEvents}
          cityLabel={homepageData.homeEventsCityLabel}
          areaLabel={homepageData.homeEventsAreaLabel}
        />
      ) : null}

      {!loading && homepageData ? (
        <HomeAuthorsFollowBand authors={homepageData.featuredAuthors} />
      ) : null}

      <section className="home-section home-map-section" aria-label="Shop map">
        <div className="site-container">
          <div className="home-map-inner">
            <ShopsMap variant="preview" />
          </div>
        </div>
      </section>

      {error ? (
        <div className="site-container home-page-banner">
          <LiveAlert message={error} />
        </div>
      ) : null}

      <HomePassportBand />

      {showFavorites && homepageData ? (
        <section className="home-section home-favorites" aria-labelledby="favorites-heading">
          <div className="site-container">
            <div className="home-favorites-header">
              <div className="home-favorites-heading-group">
                <h2 id="favorites-heading">Shops people love</h2>
              </div>
              <div className="home-favorites-header-actions">
                <Link to="/shops" className="home-favorites-see-all">
                  See all shops &rarr;
                </Link>
                {favoritesCarouselControls?.showArrows ? (
                  <div className="home-favorites-carousel-nav" aria-label="Browse shops people love">
                    <button
                      type="button"
                      className="carousel-arrow carousel-arrow-prev"
                      aria-label="Previous shops"
                      disabled={!favoritesCarouselControls.canGoPrev}
                      onClick={favoritesCarouselControls.onPrev}
                    >
                      <span aria-hidden="true">&larr;</span>
                    </button>
                    <button
                      type="button"
                      className="carousel-arrow carousel-arrow-next"
                      aria-label="Next shops"
                      disabled={!favoritesCarouselControls.canGoNext}
                      onClick={favoritesCarouselControls.onNext}
                    >
                      <span aria-hidden="true">&rarr;</span>
                    </button>
                  </div>
                ) : null}
              </div>
            </div>

            <Carousel
              ariaLabel="Shops people love"
              arrowsPlacement="external"
              onControlsChange={setFavoritesCarouselControls}
            >
              {homepageData.favorites.map((shop, index) => (
                <HomeFavoriteCard
                  key={shop.id}
                  shop={shop}
                  scoreRotation={SCORE_ROTATIONS[index % SCORE_ROTATIONS.length]}
                />
              ))}
            </Carousel>
          </div>
        </section>
      ) : null}

      <HomeRatingsBand />
      <HomeAddShopBand />
    </div>
  )
}
