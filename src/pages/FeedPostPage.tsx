import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { FeedPostCard } from '../components/FeedPostCard'
import { LiveAlert, LiveStatus } from '../components/LiveMessage'
import { getFeedPostById, type FeedPostDisplay } from '../lib/feedPosts'
import { getDisplayName } from '../lib/profiles'

export function FeedPostPage() {
  const { postId } = useParams<{ postId: string }>()
  const navigate = useNavigate()
  const [post, setPost] = useState<FeedPostDisplay | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!postId) return

    let cancelled = false
    setLoading(true)
    setError(null)

    getFeedPostById(postId)
      .then((result) => {
        if (!cancelled) setPost(result)
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load post')
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [postId])

  if (!postId) {
    return (
      <section className="page feed-post-page">
        <h1>Post not found</h1>
      </section>
    )
  }

  if (loading) {
    return (
      <section className="page feed-post-page">
        <LiveStatus message="Loading post…" />
      </section>
    )
  }

  if (error) {
    return (
      <section className="page feed-post-page">
        <Link to="/" className="back-link">
          &larr; Back home
        </Link>
        <LiveAlert message={error} />
      </section>
    )
  }

  if (!post) {
    return (
      <section className="page feed-post-page">
        <Link to="/" className="back-link">
          &larr; Back home
        </Link>
        <h1>Post not found</h1>
        <p className="reviews-empty">This post may have been removed.</p>
      </section>
    )
  }

  return (
    <section className="page feed-post-page">
      <Link to="/" className="back-link">
        &larr; Back home
      </Link>

      <h1 className="feed-post-page-title">Post by {getDisplayName(post.author)}</h1>

      <FeedPostCard
        post={post}
        onPostDeleted={() => navigate('/feed', { replace: true })}
        onPostUpdated={setPost}
      />
    </section>
  )
}
