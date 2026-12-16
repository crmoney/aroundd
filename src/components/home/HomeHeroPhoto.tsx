import { HomeHeroTicketStub } from './HomeHeroTicketStub'

const HERO_ALT = 'Shoppers browsing tables of books in an independent bookstore'

export function HomeHeroPhoto() {
  return (
    <div className="home-hero-photo">
      <picture className="home-hero-photo-picture">
        <source
          media="(min-width: 900px)"
          srcSet="/images/attyc-hero-1200.webp"
          type="image/webp"
        />
        <img
          className="home-hero-photo-img"
          src="/images/attyc-hero-700.webp"
          srcSet="/images/attyc-hero-700.webp 700w, /images/attyc-hero-1200.webp 1200w"
          sizes="(min-width: 900px) 28rem, 100vw"
          width={1200}
          height={1500}
          alt={HERO_ALT}
          fetchPriority="high"
          decoding="async"
        />
      </picture>
      <HomeHeroTicketStub className="home-hero-photo-ticket" />
    </div>
  )
}

