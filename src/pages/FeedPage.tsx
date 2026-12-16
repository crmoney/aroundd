import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { AuthPrompt } from '../components/AuthPrompt'
import { FeedPostPreviewCard } from '../components/FeedPostPreviewCard'
import { LiveAlert, LiveStatus } from '../components/LiveMessage'
import { PhotoModerationNotice } from '../components/PhotoModerationNotice'
import { SuggestedAttycans } from '../components/SuggestedAttycans'
import { useAuth } from '../lib/auth'
import { usePhotoModerationNotice } from '../hooks/usePhotoModerationNotice'
import { FEED_PAGE_SIZE, getFeedPostsPage, type FeedPostPreview } from '../lib/feedPosts'
import {
  followUser,
  getFollowedUserIds,
  getSuggestedUsers,
  type SuggestedUser,
} from '../lib/follows'

type FeedMode = 'all' | 'following'

const SUGGESTED_USERS_LIMIT = 6

function sortSuggestedUsers(users: SuggestedUser[]): SuggestedUser[] {
  return [...users].sort((a, b) => b.activity_count - a.activity_count)
}

export function FeedPage() {
  const { user, loading: authLoading } = useAuth()
  const [mode, setMode] = useState<FeedMode>('all')
  const [posts, setPosts] = useState<FeedPostPreview[]>([])
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [hasMore, setHasMore] = useState(false)
  const [followingAnyone, setFollowingAnyone] = useState<boolean | null>(null)
  const [suggestions, setSuggestions] = useState<SuggestedUser[]>([])
  const [suggestionsLoading, setSuggestionsLoading] = useState(true)
  const [followingUserIds, setFollowingUserIds] = useState<Set<string>>(() => new Set())
  const [followErrors, setFollowErrors] = useState<Record<string, string>>({})
  const { notice: photoModerationNotice } = usePhotoModerationNotice()

  const loadInitialPosts = useCallback(async () => {
    if (!user) return

    setLoading(true)
    setError(null)

    try {
      if (mode === 'following') {
        const followedIds = await getFollowedUserIds(user.id)
        setFollowingAnyone(followedIds.length > 0)
        if (followedIds.length === 0) {
          setPosts([])
          setHasMore(false)
          return
        }
      } else {
        setFollowingAnyone(null)
      }

      const result = await getFeedPostsPage({
        offset: 0,
        limit: FEED_PAGE_SIZE,
        followingUserId: mode === 'following' ? user.id : undefined,
      })
      setPosts(result.posts)
      setHasMore(result.hasMore)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load feed')
      setPosts([])
      setHasMore(false)
    } finally {
      setLoading(false)
    }
  }, [mode, user])

  useEffect(() => {
    if (!user) return
    void loadInitialPosts()
  }, [loadInitialPosts, user])

  useEffect(() => {
    if (!user) {
      setSuggestions([])
      setSuggestionsLoading(false)
      return
    }

    let cancelled = false
    setSuggestionsLoading(true)

    getSuggestedUsers(SUGGESTED_USERS_LIMIT)
      .then((users) => {
        if (!cancelled) setSuggestions(sortSuggestedUsers(users))
      })
      .catch(() => {
        if (!cancelled) setSuggestions([])
      })
      .finally(() => {
        if (!cancelled) setSuggestionsLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [user])

  async function handleLoadMore() {
    if (!user || loadingMore || !hasMore) return

    setLoadingMore(true)
    setError(null)

    try {
      const result = await getFeedPostsPage({
        offset: posts.length,
        limit: FEED_PAGE_SIZE,
        followingUserId: mode === 'following' ? user.id : undefined,
      })
      setPosts((current) => [...current, ...result.posts])
      setHasMore(result.hasMore)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load more posts')
    } finally {
      setLoadingMore(false)
    }
  }

  async function handleSuggestFollow(suggestedUser: SuggestedUser) {
    if (!user) return

    setFollowErrors((current) => {
      const next = { ...current }
      delete next[suggestedUser.user_id]
      return next
    })
    setFollowingUserIds((current) => new Set(current).add(suggestedUser.user_id))
    setSuggestions((current) => current.filter((entry) => entry.user_id !== suggestedUser.user_id))

    try {
      await followUser(user.id, suggestedUser.user_id)

      if (mode === 'following') {
        setFollowingAnyone(true)
        await loadInitialPosts()
      }
    } catch (err) {
      setSuggestions((current) => sortSuggestedUsers([...current, suggestedUser]))
      setFollowErrors((current) => ({
        ...current,
        [suggestedUser.user_id]: err instanceof Error ? err.message : 'Failed to follow user',
      }))
    } finally {
      setFollowingUserIds((current) => {
        const next = new Set(current)
        next.delete(suggestedUser.user_id)
        return next
      })
    }
  }

  if (authLoading) {
    return (
      <section className="page feed-page">
        <LiveStatus message="Checking sign-in status…" />
      </section>
    )
  }

  if (!user) {
    return (
      <section className="page feed-page">
        <AuthPrompt
          title="Sign in to view the feed"
          description="See finds and scores from the Attyc community."
        />
      </section>
    )
  }

  const showSuggestions = !suggestionsLoading && suggestions.length > 0
  const showFollowingEmpty =
    mode === 'following' && !loading && !error && followingAnyone === false
  const showFollowingNoPosts =
    mode === 'following' &&
    !loading &&
    !error &&
    followingAnyone === true &&
    posts.length === 0
  const showAllEmpty = mode === 'all' && !loading && !error && posts.length === 0

  return (
    <section className="page feed-page">
      <div className="feed-page-header">
        <div>
          <h1>Feed</h1>
          <p className="lead">Recent finds and scores from the community.</p>
        </div>
        <Link to="/feed/new" className="button">
          New post
        </Link>
      </div>

      <div className="view-toggle feed-mode-toggle" role="tablist" aria-label="Feed view">
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'all'}
          className={mode === 'all' ? 'view-toggle-btn view-toggle-btn-active' : 'view-toggle-btn'}
          onClick={() => setMode('all')}
        >
          All
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'following'}
          className={
            mode === 'following' ? 'view-toggle-btn view-toggle-btn-active' : 'view-toggle-btn'
          }
          onClick={() => setMode('following')}
        >
          Following
        </button>
      </div>

      <PhotoModerationNotice message={photoModerationNotice} />

      {showSuggestions && mode === 'all' ? (
        <SuggestedAttycans
          users={suggestions}
          variant="compact"
          followingUserIds={followingUserIds}
          followErrors={followErrors}
          onFollow={(suggestedUser) => void handleSuggestFollow(suggestedUser)}
        />
      ) : null}

      <LiveStatus message={loading ? 'Loading feed…' : null} />
      <LiveAlert message={error} />

      {showFollowingEmpty ? (
        showSuggestions ? (
          <div className="feed-empty-state feed-empty-state-with-suggestions">
            <p className="reviews-empty">Follow Attycans to see their posts here.</p>
            <SuggestedAttycans
              users={suggestions}
              variant="prominent"
              followingUserIds={followingUserIds}
              followErrors={followErrors}
              onFollow={(suggestedUser) => void handleSuggestFollow(suggestedUser)}
            />
          </div>
        ) : (
          <div className="feed-empty-state">
            <p className="reviews-empty">Follow some fellow Attycans to see their posts here.</p>
            <p className="form-help">
              Browse the main feed to discover people, then follow them from their profile pages.
            </p>
            <button type="button" className="button button-secondary" onClick={() => setMode('all')}>
              Browse all posts
            </button>
          </div>
        )
      ) : null}

      {showFollowingNoPosts ? (
        <p className="reviews-empty">No posts from people you follow yet.</p>
      ) : null}

      {showAllEmpty ? (
        <div className="feed-empty-state">
          <p className="reviews-empty">No posts yet — be the first to share a find.</p>
          <Link to="/feed/new" className="button">
            Create post
          </Link>
        </div>
      ) : null}

      {!loading && !error && posts.length > 0 ? (
        <>
          <div className="feed-post-list">
            {posts.map((post) => (
              <FeedPostPreviewCard key={post.id} post={post} />
            ))}
          </div>
          {hasMore ? (
            <div className="feed-load-more">
              <button
                type="button"
                className="button button-secondary"
                onClick={() => void handleLoadMore()}
                disabled={loadingMore}
              >
                {loadingMore ? 'Loading…' : 'Load more'}
              </button>
            </div>
          ) : null}
        </>
      ) : null}
    </section>
  )
}
