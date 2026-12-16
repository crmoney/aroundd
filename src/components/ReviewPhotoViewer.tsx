import { useEffect } from 'react'

type ReviewPhotoViewerProps = {
  src: string
  alt: string
  onClose: () => void
}

export function ReviewPhotoViewer({ src, alt, onClose }: ReviewPhotoViewerProps) {
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }

    document.addEventListener('keydown', handleKeyDown)
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      document.body.style.overflow = previousOverflow
    }
  }, [onClose])

  return (
    <div
      className="review-photo-viewer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={alt}
      onClick={onClose}
    >
      <button type="button" className="review-photo-viewer-close" onClick={onClose}>
        Close
      </button>
      <img
        src={src}
        alt={alt}
        className="review-photo-viewer-image"
        onClick={(event) => event.stopPropagation()}
      />
    </div>
  )
}
