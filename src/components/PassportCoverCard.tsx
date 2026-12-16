const COVER_BOOK_PATH =
  'M38,50 C46,45 54,45 60,50 C66,45 74,45 82,50 L82,76 C74,71 66,71 60,76 C54,71 46,71 38,76 Z M60,50 L60,76'

type PassportCoverCardProps = {
  passportNumber?: string
  className?: string
}

export function PassportCoverCard({ passportNumber, className }: PassportCoverCardProps) {
  return (
    <div className={className ? `passport-cover-card ${className}` : 'passport-cover-card'}>
      <p className="passport-cover-label">PASSPORT</p>
      <div className="passport-cover-seal" aria-hidden="true">
        <svg viewBox="0 0 120 120" width="88" height="88">
          <circle cx="60" cy="60" r="56" fill="none" stroke="#E8C57A" strokeWidth="2" />
          <circle cx="60" cy="60" r="48" fill="none" stroke="#E8C57A" strokeWidth="1" />
          <path
            d={COVER_BOOK_PATH}
            fill="none"
            stroke="#E8C57A"
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
        </svg>
      </div>
      <p className="passport-cover-brand">attyc</p>
      <p className="passport-cover-subtitle">BOOKSTORES &amp; RECORD SHOPS</p>
      {passportNumber ? (
        <p className="passport-cover-number">{passportNumber}</p>
      ) : (
        <p className="passport-cover-number">No. ······</p>
      )}
    </div>
  )
}
