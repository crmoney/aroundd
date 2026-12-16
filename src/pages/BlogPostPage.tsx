import { Link, useParams } from 'react-router-dom'
import { MarkdownContent } from '../components/MarkdownContent'
import { PageMeta } from '../components/PageMeta'
import { formatBlogDate, getFeaturedImageUrl, getPostBySlug } from '../lib/blog'

export function BlogPostPage() {
  const { slug } = useParams<{ slug: string }>()
  const post = slug ? getPostBySlug(slug) : undefined

  if (!post) {
    return (
      <section className="page blog-post-page">
        <PageMeta
          title="Post not found | Attycan"
          description="This blog post could not be found."
          path={`/blog/${slug ?? ''}`}
          noIndex
        />
        <Link to="/blog" className="back-link">
          &larr; Back to Attycan
        </Link>
        <h1>Post not found</h1>
        <p className="lead">This blog post could not be found.</p>
      </section>
    )
  }

  return (
    <section className="page blog-post-page">
      <PageMeta
        title={`${post.title} | Attycan`}
        description={post.excerpt}
        path={`/blog/${post.slug}`}
        image={getFeaturedImageUrl(post.featuredImage)}
        type="article"
      />
      <Link to="/blog" className="back-link">
        &larr; Back to Attycan
      </Link>

      <article className="blog-post-article">
        <div className="blog-post-hero">
          <img
            src={getFeaturedImageUrl(post.featuredImage)}
            alt=""
            className="blog-post-hero-image"
          />
        </div>

        <header className="blog-post-header">
          <time className="blog-post-date" dateTime={post.date}>
            {formatBlogDate(post.date)}
          </time>
          <h1>{post.title}</h1>
        </header>

        <MarkdownContent content={post.content} />
      </article>
    </section>
  )
}
