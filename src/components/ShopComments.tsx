import { MessageCircle } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { ShopDetailSectionHeading } from './ShopDetailSectionHeading'
import { useAuth } from '../lib/auth'
import {
  deleteShopComment,
  getShopComments,
  groupShopComments,
  isEditBlockedByRepliesError,
  setShopCommentResolved,
  submitShopComment,
  updateShopCommentBody,
  type ShopCommentDisplay,
  type ShopCommentThread,
} from '../lib/shopComments'
import { formatRateLimitSubmitError } from '../lib/submitErrors'
import { trackCommentPosted } from '../lib/analytics'
import { ProfileLink } from './ProfileLink'
import { ReportContent } from './ReportContent'
import { LiveAlert, LiveStatus } from './LiveMessage'

type ShopCommentsProps = {
  shopId: string
}

const REPLY_PREVIEW_COUNT = 3

function formatCommentDate(isoDate: string): string {
  return new Date(isoDate).toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

function ReplyCard({ reply, shopId }: { reply: ShopCommentDisplay; shopId: string }) {
  return (
    <article className="shop-comment-reply">
      <header className="shop-comment-header">
        <div className="shop-comment-author">
          <ProfileLink userId={reply.user_id} profile={reply.author} />
        </div>
        <div className="shop-comment-header-meta">
          <time dateTime={reply.created_at}>{formatCommentDate(reply.created_at)}</time>
          <ReportContent contentType="comment" contentId={reply.id} shopId={shopId} />
        </div>
      </header>
      <p className="shop-comment-body shop-comment-reply-body">{reply.body}</p>
    </article>
  )
}

type QuestionThreadProps = {
  thread: ShopCommentThread
  shopId: string
  currentUserId: string | null
  activeReplyId: string | null
  replyText: string
  replySubmitting: boolean
  replyError: string | null
  editingQuestionId: string | null
  editText: string
  editError: string | null
  actionLoadingId: string | null
  onReplyOpen: (questionId: string) => void
  onReplyCancel: () => void
  onReplyTextChange: (value: string) => void
  onReplySubmit: (questionId: string) => void
  onEditOpen: (question: ShopCommentDisplay) => void
  onEditCancel: () => void
  onEditTextChange: (value: string) => void
  onEditSubmit: (questionId: string) => void
  onDelete: (questionId: string) => void
  onToggleResolved: (questionId: string, resolved: boolean) => void
}

function QuestionThread({
  thread,
  shopId,
  currentUserId,
  activeReplyId,
  replyText,
  replySubmitting,
  replyError,
  editingQuestionId,
  editText,
  editError,
  actionLoadingId,
  onReplyOpen,
  onReplyCancel,
  onReplyTextChange,
  onReplySubmit,
  onEditOpen,
  onEditCancel,
  onEditTextChange,
  onEditSubmit,
  onDelete,
  onToggleResolved,
}: QuestionThreadProps) {
  const { question, replies } = thread
  const isOwner = Boolean(currentUserId && question.user_id === currentUserId)
  const hasReplies = replies.length > 0
  const isEditing = editingQuestionId === question.id
  const isReplying = activeReplyId === question.id
  const isBusy = actionLoadingId === question.id
  const [showAllReplies, setShowAllReplies] = useState(false)
  const hiddenReplyCount = Math.max(0, replies.length - REPLY_PREVIEW_COUNT)
  const visibleReplies =
    showAllReplies || hiddenReplyCount === 0
      ? replies
      : replies.slice(0, REPLY_PREVIEW_COUNT)

  return (
    <article
      id={`shop-question-${question.id}`}
      className="shop-comment-card shop-comment-question"
    >
      <header className="shop-comment-header">
        <div className="shop-comment-author">
          <MessageCircle className="shop-comment-icon" size={16} aria-hidden="true" />
          <ProfileLink userId={question.user_id} profile={question.author} />
          {question.resolved ? <span className="shop-comment-resolved-badge">Resolved</span> : null}
        </div>
        <div className="shop-comment-header-meta">
          <time dateTime={question.created_at}>{formatCommentDate(question.created_at)}</time>
          <ReportContent contentType="comment" contentId={question.id} shopId={shopId} />
        </div>
      </header>

      {isEditing ? (
        <form
          className="stack-form shop-comment-edit-form"
          onSubmit={(event) => {
            event.preventDefault()
            onEditSubmit(question.id)
          }}
        >
          <label className="field">
            <span>Edit your question</span>
            <textarea
              value={editText}
              onChange={(event) => onEditTextChange(event.target.value)}
              rows={3}
              required
              maxLength={1000}
              disabled={isBusy}
            />
          </label>
          <LiveAlert message={editError} />
          <div className="form-actions">
            <button type="submit" className="button button-secondary" disabled={isBusy || !editText.trim()}>
              {isBusy ? 'Saving…' : 'Save'}
            </button>
            <button
              type="button"
              className="button button-secondary"
              onClick={onEditCancel}
              disabled={isBusy}
            >
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <p className="shop-comment-body">{question.body}</p>
      )}

      {hasReplies ? (
        <div className="shop-comment-replies">
          {visibleReplies.map((reply) => (
            <ReplyCard key={reply.id} reply={reply} shopId={shopId} />
          ))}
          {!showAllReplies && hiddenReplyCount > 0 ? (
            <button
              type="button"
              className="text-button shop-comment-show-more-replies"
              onClick={() => setShowAllReplies(true)}
            >
              Show {hiddenReplyCount} more repl{hiddenReplyCount === 1 ? 'y' : 'ies'}
            </button>
          ) : null}
        </div>
      ) : null}

      <div className="shop-comment-actions">
        {currentUserId ? (
          <button
            type="button"
            className="text-button"
            onClick={() => (isReplying ? onReplyCancel() : onReplyOpen(question.id))}
          >
            {isReplying ? 'Cancel reply' : 'Reply'}
          </button>
        ) : null}

        {isOwner ? (
          <>
            {hasReplies ? (
              <span className="shop-comment-action-note">Can&apos;t edit after replies</span>
            ) : (
              <button
                type="button"
                className="text-button"
                onClick={() => onEditOpen(question)}
                disabled={isEditing || isBusy}
              >
                Edit
              </button>
            )}
            <button
              type="button"
              className="text-button shop-comment-delete"
              onClick={() => onDelete(question.id)}
              disabled={isBusy}
            >
              Delete
            </button>
            <label className="shop-comment-resolve-toggle">
              <input
                type="checkbox"
                checked={question.resolved}
                disabled={isBusy}
                onChange={(event) => onToggleResolved(question.id, event.target.checked)}
              />
              <span>Mark as resolved</span>
            </label>
          </>
        ) : null}
      </div>

      {isReplying ? (
        <form
          className="stack-form shop-comment-reply-form"
          onSubmit={(event) => {
            event.preventDefault()
            onReplySubmit(question.id)
          }}
        >
          <label className="field" htmlFor={`shop-comment-reply-${question.id}`}>
            <span>Your reply</span>
            <textarea
              id={`shop-comment-reply-${question.id}`}
              name="reply"
              value={replyText}
              onChange={(event) => onReplyTextChange(event.target.value)}
              rows={2}
              required
              maxLength={1000}
              placeholder="Share what you know…"
              disabled={replySubmitting}
            />
          </label>
          <LiveAlert message={replyError} />
          <button
            type="submit"
            className="button button-secondary"
            disabled={replySubmitting || !replyText.trim()}
          >
            {replySubmitting ? 'Posting…' : 'Post reply'}
          </button>
        </form>
      ) : null}
    </article>
  )
}

export function ShopComments({ shopId }: ShopCommentsProps) {
  const { user } = useAuth()
  const { hash } = useLocation()
  const [threads, setThreads] = useState<ShopCommentThread[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [body, setBody] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [activeReplyId, setActiveReplyId] = useState<string | null>(null)
  const [replyText, setReplyText] = useState('')
  const [replySubmitting, setReplySubmitting] = useState(false)
  const [replyError, setReplyError] = useState<string | null>(null)
  const [editingQuestionId, setEditingQuestionId] = useState<string | null>(null)
  const [editText, setEditText] = useState('')
  const [editError, setEditError] = useState<string | null>(null)
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null)

  async function loadComments() {
    setLoading(true)
    setError(null)

    try {
      const data = await getShopComments(shopId)
      setThreads(groupShopComments(data))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load comments')
      setThreads([])
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadComments()
  }, [shopId])

  useEffect(() => {
    if (loading || !hash.startsWith('#shop-question-')) return
    const target = document.getElementById(hash.slice(1))
    target?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [loading, hash, threads])

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    if (!user) return

    setSubmitting(true)
    setSubmitError(null)

    try {
      await submitShopComment(shopId, user.id, body)
      trackCommentPosted(shopId)
      setBody('')
      await loadComments()
    } catch (err) {
      setSubmitError(formatRateLimitSubmitError(err, 'Failed to post comment'))
    } finally {
      setSubmitting(false)
    }
  }

  async function handleReplySubmit(questionId: string) {
    if (!user) return

    setReplySubmitting(true)
    setReplyError(null)

    try {
      await submitShopComment(shopId, user.id, replyText, questionId)
      trackCommentPosted(shopId)
      setReplyText('')
      setActiveReplyId(null)
      await loadComments()
    } catch (err) {
      setReplyError(formatRateLimitSubmitError(err, 'Failed to post reply'))
    } finally {
      setReplySubmitting(false)
    }
  }

  async function handleEditSubmit(questionId: string) {
    setActionLoadingId(questionId)
    setEditError(null)

    try {
      await updateShopCommentBody(questionId, editText)
      setEditingQuestionId(null)
      setEditText('')
      await loadComments()
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to update question'
      setEditError(
        isEditBlockedByRepliesError(message)
          ? "This question can't be edited anymore since it has replies."
          : message,
      )
    } finally {
      setActionLoadingId(null)
    }
  }

  async function handleDelete(questionId: string) {
    setActionLoadingId(questionId)
    setEditError(null)

    try {
      await deleteShopComment(questionId)
      if (editingQuestionId === questionId) {
        setEditingQuestionId(null)
        setEditText('')
      }
      if (activeReplyId === questionId) {
        setActiveReplyId(null)
        setReplyText('')
      }
      await loadComments()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete question')
    } finally {
      setActionLoadingId(null)
    }
  }

  async function handleToggleResolved(questionId: string, resolved: boolean) {
    setActionLoadingId(questionId)

    try {
      await setShopCommentResolved(questionId, resolved)
      await loadComments()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update question status')
    } finally {
      setActionLoadingId(null)
    }
  }

  return (
    <section className="shop-comments" aria-labelledby="shop-comments-heading">
      <ShopDetailSectionHeading title="Questions & comments" id="shop-comments-heading" />
      <p className="form-help">
        Ask a question or leave a note for other Attycans — separate from reviews.
      </p>

      {loading ? (
        <LiveStatus message="Loading comments…" />
      ) : error ? (
        <LiveAlert message={error} />
      ) : threads.length === 0 ? (
        <p className="reviews-empty">No comments yet — start the conversation.</p>
      ) : (
        <div className="shop-comment-list">
          {threads.map((thread) => (
            <QuestionThread
              key={thread.question.id}
              thread={thread}
              shopId={shopId}
              currentUserId={user?.id ?? null}
              activeReplyId={activeReplyId}
              replyText={replyText}
              replySubmitting={replySubmitting}
              replyError={replyError}
              editingQuestionId={editingQuestionId}
              editText={editText}
              editError={editError}
              actionLoadingId={actionLoadingId}
              onReplyOpen={(questionId) => {
                setActiveReplyId(questionId)
                setReplyText('')
                setReplyError(null)
              }}
              onReplyCancel={() => {
                setActiveReplyId(null)
                setReplyText('')
                setReplyError(null)
              }}
              onReplyTextChange={setReplyText}
              onReplySubmit={handleReplySubmit}
              onEditOpen={(question) => {
                setEditingQuestionId(question.id)
                setEditText(question.body)
                setEditError(null)
              }}
              onEditCancel={() => {
                setEditingQuestionId(null)
                setEditText('')
                setEditError(null)
              }}
              onEditTextChange={setEditText}
              onEditSubmit={handleEditSubmit}
              onDelete={handleDelete}
              onToggleResolved={handleToggleResolved}
            />
          ))}
        </div>
      )}

      {user ? (
        <div className="shop-comment-form-panel">
          <form className="stack-form shop-comment-form" onSubmit={handleSubmit}>
            <label className="field">
              <span>Ask a question</span>
              <textarea
                value={body}
                onChange={(event) => setBody(event.target.value)}
                rows={3}
                required
                maxLength={1000}
                placeholder="Does anyone know if they have a good poetry section?"
              />
            </label>

            <LiveAlert message={submitError} />

            <button
              type="submit"
              className="button button-secondary"
              disabled={submitting || !body.trim()}
            >
              {submitting ? 'Posting…' : 'Post question'}
            </button>
          </form>
        </div>
      ) : null}
    </section>
  )
}
