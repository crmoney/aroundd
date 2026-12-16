type ScoreBarProps = {
  label: string
  value: number
  max?: number
}

export function ScoreBar({ label, value, max = 5 }: ScoreBarProps) {
  const clamped = Math.max(0, Math.min(value, max))
  const percent = (clamped / max) * 100

  return (
    <div className="score-bar">
      <div className="score-bar-header">
        <span>{label}</span>
        <strong>{clamped.toFixed(1)}</strong>
      </div>
      <div className="score-bar-track" aria-hidden="true">
        <div className="score-bar-fill" style={{ width: `${percent}%` }} />
      </div>
    </div>
  )
}
