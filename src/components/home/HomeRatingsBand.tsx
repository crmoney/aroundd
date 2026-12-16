import { Link } from 'react-router-dom'

export function HomeRatingsBand() {
  return (
    <section className="home-ratings-band home-ratings-band--compact" aria-labelledby="home-ratings-heading">
      <div className="site-container home-ratings-band-inner">
        <h2 id="home-ratings-heading" className="home-ratings-heading">
          Four things we rate every shop on.
        </h2>
        <p className="home-ratings-lead">
          Every review scores the same four things, so a Savannah bookstore and an LA record shop
          can sit side by side on the same map.
        </p>
        <Link to="/methodology" className="home-ratings-link">
          Read the methodology &rarr;
        </Link>
      </div>
    </section>
  )
}
