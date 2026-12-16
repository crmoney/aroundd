import { useId } from 'react'

type RatingButtonGroupProps = {
  label: string
  description?: string
  name: string
  value: number | null
  onChange: (value: number) => void
}

const RATING_VALUES = [1, 2, 3, 4, 5] as const

export function RatingButtonGroup({
  label,
  description,
  name,
  value,
  onChange,
}: RatingButtonGroupProps) {
  const labelId = useId()
  const descriptionId = useId()

  return (
    <fieldset className="rating-row">
      <legend className="visually-hidden">{label}</legend>
      <div className="rating-row-inner">
        <div className="rating-row-copy">
          <p id={labelId} className="rating-row-label">
            {label}
          </p>
          {description ? (
            <p id={descriptionId} className="rating-row-description">
              {description}
            </p>
          ) : null}
        </div>

        <div className="rating-row-control">
          <div
            className="rating-segmented"
            role="radiogroup"
            aria-labelledby={labelId}
            aria-describedby={description ? descriptionId : undefined}
          >
            {RATING_VALUES.map((rating) => {
              const inputId = `${name}-${rating}`
              const isSelected = value === rating

              return (
                <label
                  key={rating}
                  htmlFor={inputId}
                  className={`rating-segment${isSelected ? ' rating-segment-selected' : ''}`}
                >
                  <input
                    id={inputId}
                    type="radio"
                    name={name}
                    className="visually-hidden"
                    value={rating}
                    checked={isSelected}
                    onChange={() => onChange(rating)}
                    aria-label={`${label}: ${rating} out of 5`}
                  />
                  <span aria-hidden="true">{rating}</span>
                </label>
              )
            })}
          </div>
          <div className="rating-segmented-scale" aria-hidden="true">
            <span>POOR</span>
            <span>EXCEPTIONAL</span>
          </div>
        </div>
      </div>
    </fieldset>
  )
}
