const WATERMARK_BOOK_PATH =
  'M38,50 C46,45 54,45 60,50 C66,45 74,45 82,50 L82,76 C74,71 66,71 60,76 C54,71 46,71 38,76 Z M60,50 L60,76'

export function PassportPageWatermark() {
  return (
    <div className="passport-page-watermark" aria-hidden="true">
      <svg viewBox="0 0 120 120" role="presentation">
        <circle cx="60" cy="60" r="56" fill="none" stroke="currentColor" strokeWidth="2" />
        <circle cx="60" cy="60" r="48" fill="none" stroke="currentColor" strokeWidth="1" />
        <path
          d={WATERMARK_BOOK_PATH}
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  )
}
