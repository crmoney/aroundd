import { Link } from 'react-router-dom'
import {
  formatFeedPostPrice,
  formatFeedPostTime,
  type FeedPostPreview,
} from '../lib/feedPosts'
import { getDisplayName } from '../lib/profiles'
import { ProfileLink } from './ProfileLink'

type FeedPostPreviewCardProps = {
  post: FeedPostPreview
}

function commentLinkLabel(count: number): string {
  if (count === 0) return 'Comment'
  if (count === 1) return '1 comment'
  return `${count} comments`
}

export function FeedPostPreviewCard({ post }: FeedPostPreviewCardProps) {
  return (
    <article className="feed-post-preview-card">
      <header className="feed-post-header">
        <div className="feed-post-author">
          <ProfileLink userId={post.user_id} profile={post.author} />
          <time dateTime={post.created_at}>{formatFeedPostTime(post.created_at)}</time>
        </div>
      </header>

      <Link to={`/feed/posts/${post.id}`} className="feed-post-preview-body-link">
        <p className="feed-post-body">{post.body}</p>

        {post.photo_url ? (
          <img
            src={post.photo_url}
            alt={`Photo from ${getDisplayName(post.author)}'s post`}
            className="feed-post-photo"
            loading="lazy"
          />
        ) : null}

        {post.shop_id && post.shop_name ? (
          <p className="feed-post-shop-tag">
            Found at <span className="feed-post-shop-link">{post.shop_name}</span>
          </p>
        ) : null}

        {post.price != null ? (
          <p className="feed-post-price">{formatFeedPostPrice(post.price)}</p>
        ) : null}
      </Link>

      <footer className="feed-post-preview-footer">
        <Link to={`/feed/posts/${post.id}`} className="feed-post-preview-comments-link">
          {commentLinkLabel(post.comment_count)}
        </Link>
      </footer>
    </article>
  )
}
