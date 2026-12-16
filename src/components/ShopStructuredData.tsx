import { Helmet } from 'react-helmet-async'
import { buildShopLocalBusinessJsonLd } from '../lib/shopStructuredData'
import type { ShopReviewsData } from '../lib/reviews'
import type { Shop } from '../types/database'

type ShopStructuredDataProps = {
  shop: Shop
  reviewsData: ShopReviewsData | null
}

export function ShopStructuredData({ shop, reviewsData }: ShopStructuredDataProps) {
  const jsonLd = buildShopLocalBusinessJsonLd(shop, reviewsData)

  return (
    <Helmet>
      <script type="application/ld+json">{JSON.stringify(jsonLd)}</script>
    </Helmet>
  )
}
