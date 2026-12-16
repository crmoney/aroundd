import { Link } from 'react-router-dom'
import type { HomeFavoriteShop } from '../../lib/homepage'
import { ShopMetaBadges } from '../ShopMetaBadges'
import { ShopMediaThumbnail } from './ShopMediaThumbnail'
import { ShopRatingGrid } from './ShopRatingGrid'

type HomeFavoriteCardProps = {
  shop: HomeFavoriteShop
  scoreRotation?: number
}

function formatLocation(shop: HomeFavoriteShop): string {
  const location = [shop.city, shop.state].filter(Boolean).join(', ')
  return location || 'Location unknown'
}

export function HomeFavoriteCard({ shop, scoreRotation = -8 }: HomeFavoriteCardProps) {
  const hasReviews = shop.reviewCount > 0 && shop.overallScore != null && shop.averages

  return (
    <article className="home-favorite-card">
      <div className="home-favorite-card-media">
        <Link to={`/shops/${shop.id}`} className="home-favorite-card-media-link">
          <ShopMediaThumbnail
            shopType={shop.shop_type}
            photoUrl={shop.coverPhotoUrl}
            className="home-favorite-card-image"
          />
        </Link>
        {hasReviews ? (
          <span
            className="home-favorite-score-sticker"
            style={{ transform: `rotate(${scoreRotation}deg)` }}
          >
            {shop.overallScore!.toFixed(1)}
          </span>
        ) : null}
      </div>

      <div className="home-favorite-card-body">
        <ShopMetaBadges shopType={shop.shop_type} inventory={shop.inventory} />

        <Link to={`/shops/${shop.id}`} className="home-favorite-card-heading-link">
          <h3>{shop.name}</h3>
          <p className="home-favorite-card-location">{formatLocation(shop)}</p>
        </Link>

        {hasReviews && shop.averages ? (
          <ShopRatingGrid
            averages={shop.averages}
            className="home-favorite-card-ratings"
            sentenceCaseLabels
          />
        ) : (
          <div className="home-favorite-empty-state">
            <span className="home-favorite-empty-label">No reviews yet</span>
            <Link to={`/shops/${shop.id}?review=1`} className="home-favorite-empty-cta">
              Be the first &rarr;
            </Link>
          </div>
        )}
      </div>
    </article>
  )
}
