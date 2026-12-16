import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AuthPrompt } from '../components/AuthPrompt'
import { ShopPicker } from '../components/ShopPicker'
import { useAuth } from '../lib/auth'
import { createFeedPost } from '../lib/feedPosts'
import { formatRateLimitSubmitError } from '../lib/submitErrors'
import { resizeImageForUpload } from '../lib/resizeImage'
import { usePhotoModerationNotice } from '../hooks/usePhotoModerationNotice'
import { PhotoModerationNotice } from '../components/PhotoModerationNotice'
import { LiveAlert, LiveStatus } from '../components/LiveMessage'
import type { ShopTagOption } from '../lib/shops'

export function CreateFeedPostPage() {
  const { user, loading: authLoading } = useAuth()
  const navigate = useNavigate()
  const [body, setBody] = useState('')
  const [selectedShop, setSelectedShop] = useState<ShopTagOption | null>(null)
  const [price, setPrice] = useState('')
  const [photoFile, setPhotoFile] = useState<File | null>(null)
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null)
  const [photoProcessing, setPhotoProcessing] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { notice: photoModerationNotice, onImageFlagged } = usePhotoModerationNotice()

  if (authLoading) {
    return (
      <section className="page create-feed-post-page">
        <LiveStatus message="Checking sign-in status…" />
      </section>
    )
  }

  if (!user) {
    return (
      <section className="page create-feed-post-page">
        <Link to="/" className="back-link">
          &larr; Back home
        </Link>
        <AuthPrompt
          title="Sign in to post"
          description="Create an account or sign in to share finds with the community."
        />
      </section>
    )
  }

  const activeUserId = user.id

  async function handlePhotoChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) {
      setPhotoFile(null)
      setPhotoPreviewUrl(null)
      return
    }

    setPhotoProcessing(true)
    setError(null)

    try {
      const resized = await resizeImageForUpload(file)
      setPhotoFile(resized)
      setPhotoPreviewUrl(URL.createObjectURL(resized))
    } catch (err) {
      setPhotoFile(null)
      setPhotoPreviewUrl(null)
      setError(err instanceof Error ? err.message : 'Failed to process photo')
    } finally {
      setPhotoProcessing(false)
    }
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()

    const trimmedBody = body.trim()
    if (!trimmedBody) {
      setError('Caption is required')
      return
    }

    let parsedPrice: number | null = null
    if (price.trim()) {
      const value = Number(price)
      if (!Number.isFinite(value) || value < 0) {
        setError('Price must be a valid non-negative number')
        return
      }
      parsedPrice = value
    }

    setSubmitting(true)
    setError(null)

    try {
      await createFeedPost(
        activeUserId,
        {
          body: trimmedBody,
          shopId: selectedShop?.id ?? null,
          price: parsedPrice,
          photoFile,
        },
        photoFile ? { onImageFlagged } : undefined,
      )
      navigate('/feed')
    } catch (err) {
      setError(formatRateLimitSubmitError(err, 'Failed to create post'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <section className="page create-feed-post-page">
      <Link to="/" className="back-link">
        &larr; Back home
      </Link>

      <h1>Create post</h1>
      <p className="lead">Share a find, a haul, or a shop you love with the community.</p>

      <form className="stack-form feed-post-form" onSubmit={handleSubmit}>
        <label className="field">
          <span>Caption</span>
          <textarea
            value={body}
            onChange={(event) => setBody(event.target.value)}
            rows={5}
            required
            disabled={submitting}
            placeholder="What did you find?"
          />
        </label>

        <label className="field">
          <span>Photo (optional)</span>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif"
            onChange={(event) => void handlePhotoChange(event)}
            disabled={submitting || photoProcessing}
          />
        </label>

        {photoPreviewUrl ? (
          <img src={photoPreviewUrl} alt="" className="feed-post-form-preview" />
        ) : null}

        <label className="field">
          <span>Shop tag (optional)</span>
          <ShopPicker selectedShop={selectedShop} onSelect={setSelectedShop} />
        </label>

        <label className="field">
          <span>Price (optional)</span>
          <input
            type="number"
            min="0"
            step="0.01"
            inputMode="decimal"
            value={price}
            onChange={(event) => setPrice(event.target.value)}
            placeholder="24"
            disabled={submitting}
          />
        </label>

        <LiveAlert message={error} />
        <PhotoModerationNotice message={photoModerationNotice} />

        <button
          type="submit"
          className="button"
          disabled={submitting || photoProcessing || !body.trim()}
        >
          {submitting ? 'Posting…' : 'Post'}
        </button>
      </form>
    </section>
  )
}
