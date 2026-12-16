import { useId, useState } from 'react'
import { formatTodayHoursSummary, getTodayHoursSummary, shopHoursLines } from '../lib/shopHours'

type ShopTodayHoursProps = {
  hours: unknown
}

export function ShopTodayHours({ hours }: ShopTodayHoursProps) {
  const lines = shopHoursLines(hours)
  const summary = getTodayHoursSummary(lines)
  const [expanded, setExpanded] = useState(false)
  const panelId = useId()

  if (!lines.length || !summary) return null

  return (
    <div className="shop-hours">
      <p className="shop-hours-today">{formatTodayHoursSummary(summary)}</p>
      <button
        type="button"
        className="text-button shop-hours-toggle"
        aria-expanded={expanded}
        aria-controls={panelId}
        onClick={() => setExpanded((open) => !open)}
      >
        {expanded ? 'Hide hours' : 'See all hours'}
      </button>
      {expanded ? (
        <ul id={panelId} className="hours-list shop-hours-list">
          {lines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
