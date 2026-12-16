import { Link } from 'react-router-dom'
import { PageMeta } from '../components/PageMeta'
import { ATTYCAN_TAGLINE, formatBlogDate, getAllPosts, getFeaturedImageUrl } from '../lib/blog'

export function BlogPage() {
  const posts = getAllPosts()

  return (
    <section className="page blog-page">
      <PageMeta
        title="Attycan Blog | Bookstores, Record Shops & More"
        description={ATTYCAN_TAGLINE}
        path="/blog"
      />
      <header className="blog-brand">
        <h1>Attycan</h1>
        <p className="lead blog-tagline">{ATTYCAN_TAGLINE}</p>
      </header>

      {posts.length === 0 ? (
        <p className="reviews-empty">New posts coming soon.</p>
      ) : (
        <ul className="blog-post-grid">
          {posts.map((post) => (
            <li key={post.slug}>
              <Link to={`/blog/${post.slug}`} className="blog-post-card">
                <div className="blog-post-card-media">
                  <img
                    src={getFeaturedImageUrl(post.featuredImage)}
                    alt=""
                    className="blog-post-card-image"
                    loading="lazy"
                  />
                </div>
                <div className="blog-post-card-body">
                  <time className="blog-post-date" dateTime={post.date}>
                    {formatBlogDate(post.date)}
                  </time>
                  <h2>{post.title}</h2>
                  <p className="blog-post-excerpt">{post.excerpt}</p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
