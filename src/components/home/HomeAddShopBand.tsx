import { Link } from 'react-router-dom'

export function HomeAddShopBand() {
  return (
    <section className="home-add-shop-band" aria-labelledby="home-add-shop-heading">
      <div className="site-container home-add-shop-band-inner">
        <div className="home-add-shop-copy">
          <h2 id="home-add-shop-heading" className="home-add-shop-heading">
            Know a shop we&apos;re missing?
          </h2>
          <p className="home-add-shop-lead">
            Add it in a minute. Every shop you add helps the next person find it.
          </p>
        </div>
        <Link to="/shops/add" className="home-add-shop-button">
          Add a shop
        </Link>
      </div>
    </section>
  )
}
