import { useState } from 'react'
import { absoluteUrl } from '../lib/site'

type ShareEventButtonProps = {
  eventId: string
  title: string
  shopName: string
}

function CopyLinkIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path
        fill="currentColor"
        d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z"
      />
    </svg>
  )
}

export function ShareEventButton({ eventId, title, shopName }: ShareEventButtonProps) {
  const [copied, setCopied] = useState(false)
  const eventUrl = absoluteUrl(`/events/${eventId}`)
  const canNativeShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function'

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(eventUrl)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2500)
    } catch {
      window.prompt('Copy this link:', eventUrl)
    }
  }

  async function handleShare() {
    if (!canNativeShare) return

    try {
      await navigator.share({
        title,
        text: `${title} at ${shopName} on aroundd`,
        url: eventUrl,
      })
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return
    }
  }

  return (
    <div className="share-event-button-wrap">
      <div className="share-event-actions">
        {canNativeShare ? (
          <button type="button" className="button button-secondary" onClick={handleShare}>
            Share
          </button>
        ) : null}
        <button
          type="button"
          className="share-shop-copy-link"
          onClick={copyLink}
          aria-label="Copy link"
          title="Copy link"
        >
          <CopyLinkIcon />
        </button>
      </div>
      {copied ? (
        <p className="share-shop-button-feedback" role="status" aria-live="polite">
          Link copied!
        </p>
      ) : null}
    </div>
  )
}
