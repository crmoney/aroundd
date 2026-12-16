import { Link } from 'react-router-dom'
import type { HomeFeaturedAuthor } from '../../lib/homepage'

type HomeAuthorsFollowBandProps = {
  authors: HomeFeaturedAuthor[]
}

export function HomeAuthorsFollowBand({ authors }: HomeAuthorsFollowBandProps) {
  if (authors.length === 0) return null

  return (
    <section className="home-section home-authors-band" aria-labelledby="home-authors-heading">
      <div className="site-container home-authors-band-inner">
        <h2 id="home-authors-heading">Never miss your favorite authors</h2>
        <p className="home-authors-lead">
          Follow any author on an event page and we&apos;ll email you when they have an event near
          you.
        </p>
        <ul className="home-authors-list">
          {authors.map((author) => (
            <li key={author.slug}>
              <Link to={`/authors/${author.slug}`} className="home-authors-link">
                {author.name}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
