import { RATING_CATEGORIES, type RatingAverages } from '../../lib/reviewScores'

type ShopRatingGridProps = {
  averages: RatingAverages
  className?: string
  /** When true, category labels use sentence case instead of uppercase. */
  sentenceCaseLabels?: boolean
}

export function ShopRatingGrid({ averages, className, sentenceCaseLabels = false }: ShopRatingGridProps) {
  return (
    <div className={className ?? 'home-rating-grid'}>
      {RATING_CATEGORIES.map(({ key, label }) => {
        const value = averages[key]
        const percent = Math.max(0, Math.min((value / 5) * 100, 100))
        const displayLabel = sentenceCaseLabels ? label : label.toUpperCase()

        return (
          <div key={key} className="home-rating-grid-item">
            <span
              className={
                sentenceCaseLabels
                  ? 'home-rating-grid-label home-rating-grid-label--sentence'
                  : 'home-rating-grid-label'
              }
            >
              {displayLabel}
            </span>
            <div className="score-bar-track" aria-hidden="true">
              <div className="score-bar-fill" style={{ width: `${percent}%` }} />
            </div>
          </div>
        )
      })}
    </div>
  )
}
