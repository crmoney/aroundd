import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import {
  addFeedPostComment,
  formatFeedPostPrice,
  formatFeedPostTime,
  getFeedPostComments,
  isFeedContentAuthor,
  removeFeedPost,
  removeFeedPostComment,
  updateFeedPost,
  type FeedPostCommentDisplay,
  type FeedPostDisplay,
} from '../lib/feedPosts'
import { getDisplayName } from '../lib/profiles'
import { formatRateLimitSubmitError } from '../lib/submitErrors'
import { getShopById, type ShopTagOption } from '../lib/shops'
import { resizeImageForUpload } from '../lib/resizeImage'
import { usePhotoModerationNotice } from '../hooks/usePhotoModerationNotice'
import { PhotoModerationNotice } from './PhotoModerationNotice'
import { LiveAlert, LiveStatus } from './LiveMessage'
import { ProfileLink } from './ProfileLink'
import { ReportContent } from './ReportContent'
import { ShopPicker } from './ShopPicker'

type FeedPostCardProps = {
  post: FeedPostDisplay
  onPostDeleted?: () => void
  onPostUpdated?: (post: FeedPostDisplay) => void
}

function FeedPostCommentItem({
  comment,
  currentUserId,
  authReady,
  shopId,
  onDeleted,
}: {
  comment: FeedPostCommentDisplay
  currentUserId: string | null
  authReady: boolean
  shopId: string | null
  onDeleted: () => void
}) {
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const isOwner =
    authReady && isFeedContentAuthor(currentUserId, comment.user_id)

  async function handleDelete() {
    if (!isOwner) return

    setDeleting(true)
    setError(null)

    try {
      await removeFeedPostComment(comment.id)
      onDeleted()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete comment')
    } finally {
      setDeleting(false)
    }
  }

  return (
    <article className="feed-post-comment">
      <header className="feed-post-comment-header">
        <ProfileLink userId={comment.user_id} profile={comment.author} />
        <div className="feed-post-comment-meta">
          <time dateTime={comment.created_at}>{formatFeedPostTime(comment.created_at)}</time>
          <ReportContent
            contentType="feed_post_comment"
            contentId={comment.id}
            shopId={shopId}
            authorUserId={comment.user_id}
          />
        </div>
      </header>
      <p className="feed-post-comment-body">{comment.body}</p>
      {isOwner ? (
        <button
          type="button"
          className="text-button feed-post-delete-button"
          onClick={() => void handleDelete()}
          disabled={deleting}
        >
          {deleting ? 'Deleting…' : 'Delete'}
        </button>
      ) : null}
      <LiveAlert message={error} />
    </article>
  )
}

export function FeedPostCard({ post, onPostDeleted, onPostUpdated }: FeedPostCardProps) {
  const { user, loading: authLoading } = useAuth()
  const [displayPost, setDisplayPost] = useState(post)
  const [comments, setComments] = useState<FeedPostCommentDisplay[]>([])
  const [commentsLoading, setCommentsLoading] = useState(true)
  const [commentsError, setCommentsError] = useState<string | null>(null)
  const [commentBody, setCommentBody] = useState('')
  const [commentSubmitting, setCommentSubmitting] = useState(false)
  const [commentError, setCommentError] = useState<string | null>(null)
  const [deletingPost, setDeletingPost] = useState(false)
  const [deletePostError, setDeletePostError] = useState<string | null>(null)
  const [isEditing, setIsEditing] = useState(false)
  const [editBody, setEditBody] = useState(post.body)
  const [editPrice, setEditPrice] = useState(post.price != null ? String(post.price) : '')
  const [editSelectedShop, setEditSelectedShop] = useState<ShopTagOption | null>(null)
  const [editPhotoFile, setEditPhotoFile] = useState<File | null>(null)
  const [editPhotoPreview, setEditPhotoPreview] = useState<string | null>(post.photo_url)
  const [removePhoto, setRemovePhoto] = useState(false)
  const [photoProcessing, setPhotoProcessing] = useState(false)
  const [editSubmitting, setEditSubmitting] = useState(false)
  const [editError, setEditError] = useState<string | null>(null)
  const { notice: photoModerationNotice, onImageFlagged } = usePhotoModerationNotice()

  const authReady = !authLoading
  const currentUserId = user?.id ?? null
  const isPostOwner = authReady && isFeedContentAuthor(currentUserId, displayPost.user_id)

  useEffect(() => {
    setDisplayPost(post)
  }, [post])

  const refreshComments = useCallback(async () => {
    setCommentsLoading(true)
    setCommentsError(null)

    try {
      const data = await getFeedPostComments(displayPost.id)
      setComments(data)
    } catch (err) {
      setCommentsError(err instanceof Error ? err.message : 'Failed to load comments')
      setComments([])
    } finally {
      setCommentsLoading(false)
    }
  }, [displayPost.id])

  useEffect(() => {
    void refreshComments()
  }, [refreshComments])

  async function handleCommentSubmit(event: React.FormEvent) {
    event.preventDefault()
    if (!user) return

    setCommentSubmitting(true)
    setCommentError(null)

    try {
      await addFeedPostComment(displayPost.id, user.id, commentBody)
      setCommentBody('')
      await refreshComments()
    } catch (err) {
      setCommentError(formatRateLimitSubmitError(err, 'Failed to post comment'))
    } finally {
      setCommentSubmitting(false)
    }
  }

  async function handleDeletePost() {
    if (!isPostOwner) return

    setDeletingPost(true)
    setDeletePostError(null)

    try {
      await removeFeedPost(displayPost.id)
      onPostDeleted?.()
    } catch (err) {
      setDeletePostError(err instanceof Error ? err.message : 'Failed to delete post')
    } finally {
      setDeletingPost(false)
    }
  }

  async function handleEditOpen() {
    if (!isPostOwner) return

    setIsEditing(true)
    setEditError(null)
    setEditBody(displayPost.body)
    setEditPrice(displayPost.price != null ? String(displayPost.price) : '')
    setEditPhotoFile(null)
    setEditPhotoPreview(displayPost.photo_url)
    setRemovePhoto(false)

    if (displayPost.shop_id) {
      try {
        const shop = await getShopById(displayPost.shop_id)
        if (shop) {
          setEditSelectedShop({
            id: shop.id,
            name: shop.name,
            city: shop.city,
            state: shop.state,
          })
          return
        }
      } catch {
        // Fall back to name-only tag if shop lookup fails.
      }
    }

    setEditSelectedShop(
      displayPost.shop_id && displayPost.shop_name
        ? {
            id: displayPost.shop_id,
            name: displayPost.shop_name,
            city: null,
            state: null,
          }
        : null,
    )
  }

  function handleEditCancel() {
    setIsEditing(false)
    setEditError(null)
    setEditPhotoFile(null)
    setRemovePhoto(false)
  }

  async function handleEditPhotoChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return

    setPhotoProcessing(true)
    setEditError(null)

    try {
      const resized = await resizeImageForUpload(file)
      setEditPhotoFile(resized)
      setEditPhotoPreview(URL.createObjectURL(resized))
      setRemovePhoto(false)
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Failed to process photo')
    } finally {
      setPhotoProcessing(false)
    }
  }

  function handleRemovePhoto() {
    setEditPhotoFile(null)
    setEditPhotoPreview(null)
    setRemovePhoto(true)
  }

  async function handleEditSubmit(event: React.FormEvent) {
    event.preventDefault()
    if (!isPostOwner || !currentUserId) return

    const trimmedBody = editBody.trim()
    if (!trimmedBody) {
      setEditError('Caption is required')
      return
    }

    let parsedPrice: number | null = null
    if (editPrice.trim()) {
      const value = Number(editPrice)
      if (!Number.isFinite(value) || value < 0) {
        setEditError('Price must be a valid non-negative number')
        return
      }
      parsedPrice = value
    }

    setEditSubmitting(true)
    setEditError(null)

    try {
      const updatedPost = await updateFeedPost(
        displayPost.id,
        currentUserId,
        {
          body: trimmedBody,
          shopId: editSelectedShop?.id ?? null,
          price: parsedPrice,
          photoFile: editPhotoFile,
          removePhoto,
        },
        editPhotoFile ? { onImageFlagged } : undefined,
      )
      setDisplayPost(updatedPost)
      onPostUpdated?.(updatedPost)
      setIsEditing(false)
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Failed to save changes')
    } finally {
      setEditSubmitting(false)
    }
  }

  return (
    <article className="feed-post-card">
      <header className="feed-post-header">
        <div className="feed-post-author">
          <ProfileLink userId={displayPost.user_id} profile={displayPost.author} />
          <time dateTime={displayPost.created_at}>{formatFeedPostTime(displayPost.created_at)}</time>
        </div>
        <div className="feed-post-header-actions">
          <ReportContent
            contentType="feed_post"
            contentId={displayPost.id}
            shopId={displayPost.shop_id}
            authorUserId={displayPost.user_id}
          />
          {isPostOwner ? (
            <>
              {!isEditing ? (
                <button
                  type="button"
                  className="text-button feed-post-action-button"
                  onClick={() => void handleEditOpen()}
                >
                  Edit
                </button>
              ) : null}
              <button
                type="button"
                className="text-button feed-post-delete-button"
                onClick={() => void handleDeletePost()}
                disabled={deletingPost || isEditing}
              >
                {deletingPost ? 'Deleting…' : 'Delete post'}
              </button>
            </>
          ) : null}
        </div>
      </header>

      <PhotoModerationNotice message={!isEditing ? photoModerationNotice : null} />

      {isEditing ? (
        <form className="stack-form feed-post-edit-form" onSubmit={handleEditSubmit}>
          <label className="field">
            <span>Caption</span>
            <textarea
              value={editBody}
              onChange={(event) => setEditBody(event.target.value)}
              rows={5}
              required
              disabled={editSubmitting}
            />
          </label>

          <label className="field">
            <span>Photo</span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif"
              onChange={(event) => void handleEditPhotoChange(event)}
              disabled={editSubmitting || photoProcessing}
            />
          </label>

          {editPhotoPreview ? (
            <img src={editPhotoPreview} alt="" className="feed-post-form-preview" />
          ) : null}

          {displayPost.photo_url || editPhotoPreview ? (
            <button
              type="button"
              className="text-button"
              onClick={handleRemovePhoto}
              disabled={editSubmitting || photoProcessing || removePhoto}
            >
              Remove photo
            </button>
          ) : null}

          <label className="field">
            <span>Shop tag</span>
            <ShopPicker selectedShop={editSelectedShop} onSelect={setEditSelectedShop} />
          </label>

          <label className="field">
            <span>Price</span>
            <input
              type="number"
              min="0"
              step="0.01"
              inputMode="decimal"
              value={editPrice}
              onChange={(event) => setEditPrice(event.target.value)}
              placeholder="24"
              disabled={editSubmitting}
            />
          </label>

          <LiveAlert message={editError} />

          <div className="form-actions">
            <button type="submit" className="button" disabled={editSubmitting || photoProcessing}>
              {editSubmitting ? 'Saving…' : 'Save changes'}
            </button>
            <button
              type="button"
              className="button button-secondary"
              onClick={handleEditCancel}
              disabled={editSubmitting}
            >
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <>
          <p className="feed-post-body">{displayPost.body}</p>

          {displayPost.photo_url ? (
            <img
              src={displayPost.photo_url}
              alt={`Photo from ${getDisplayName(displayPost.author)}'s post`}
              className="feed-post-photo"
              loading="lazy"
            />
          ) : null}

          {displayPost.shop_id && displayPost.shop_name ? (
            <p className="feed-post-shop-tag">
              Found at{' '}
              <Link to={`/shops/${displayPost.shop_id}`} className="feed-post-shop-link">
                {displayPost.shop_name}
              </Link>
            </p>
          ) : null}

          {displayPost.price != null ? (
            <p className="feed-post-price">{formatFeedPostPrice(displayPost.price)}</p>
          ) : null}
        </>
      )}

      <LiveAlert message={deletePostError} />

      <section className="feed-post-comments">
        <h2>Comments</h2>

        {commentsLoading ? (
          <LiveStatus message="Loading comments…" />
        ) : commentsError ? (
          <LiveAlert message={commentsError} />
        ) : comments.length === 0 ? (
          <p className="reviews-empty">No comments yet.</p>
        ) : (
          <div className="feed-post-comment-list">
            {comments.map((comment) => (
              <FeedPostCommentItem
                key={comment.id}
                comment={comment}
                currentUserId={currentUserId}
                authReady={authReady}
                shopId={displayPost.shop_id}
                onDeleted={() => void refreshComments()}
              />
            ))}
          </div>
        )}

        {user ? (
          <form className="stack-form feed-post-comment-form" onSubmit={handleCommentSubmit}>
            <label className="field" htmlFor={`feed-post-comment-${displayPost.id}`}>
              <span>Add a comment</span>
              <textarea
                id={`feed-post-comment-${displayPost.id}`}
                value={commentBody}
                onChange={(event) => setCommentBody(event.target.value)}
                rows={3}
                disabled={commentSubmitting}
              />
            </label>
            <LiveAlert message={commentError} />
            <button
              type="submit"
              className="button button-secondary"
              disabled={commentSubmitting || !commentBody.trim()}
            >
              {commentSubmitting ? 'Posting…' : 'Comment'}
            </button>
          </form>
        ) : null}
      </section>
    </article>
  )
}
