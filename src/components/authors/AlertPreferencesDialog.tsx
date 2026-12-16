import { useEffect, useState } from 'react'
import { fetchVisitorGeo } from '../../lib/geo'
import { findMetroAreaContaining, METRO_AREAS } from '../../lib/metroAreas'
import { upsertAlertPreferences } from '../../lib/authorFollows'

type AlertPreferencesDialogProps = {
  userId: string
  onClose: () => void
  onSaved: () => void
}

const RADIUS_OPTIONS = [10, 25, 50, 100] as const

export function AlertPreferencesDialog({ userId, onClose, onSaved }: AlertPreferencesDialogProps) {
  const [areaLabel, setAreaLabel] = useState('')
  const [lat, setLat] = useState<number | null>(null)
  const [lng, setLng] = useState<number | null>(null)
  const [radiusMiles, setRadiusMiles] = useState(25)
  const [emailAlerts, setEmailAlerts] = useState(true)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    fetchVisitorGeo()
      .then((geo) => {
        if (cancelled) return
        if (geo?.lat != null && geo.lon != null) {
          const metro = findMetroAreaContaining(geo.lat, geo.lon)
          if (metro) {
            setAreaLabel(metro.name)
            setLat(metro.lat)
            setLng(metro.lng)
          } else {
            setAreaLabel(geo.city?.trim() || 'Near you')
            setLat(geo.lat)
            setLng(geo.lon)
          }
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  function pickMetro(area: (typeof METRO_AREAS)[number]) {
    setAreaLabel(area.name)
    setLat(area.lat)
    setLng(area.lng)
  }

  async function handleSave() {
    setError(null)
    if (lat == null || lng == null || !areaLabel.trim()) {
      setError('Choose an area for alerts.')
      return
    }
    setSaving(true)
    try {
      await upsertAlertPreferences(userId, {
        area_label: areaLabel.trim(),
        area_lat: lat,
        area_lng: lng,
        radius_miles: radiusMiles,
        email_alerts: emailAlerts,
      })
      onSaved()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save preferences')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="modal-card alert-prefs-dialog"
        role="dialog"
        aria-labelledby="alert-prefs-title"
        aria-modal="true"
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id="alert-prefs-title">Where should we watch for events?</h2>
        <p className="alert-prefs-lead">
          We&apos;ll use this area when emailing you about authors you follow.
        </p>

        {loading ? <p>Loading your area…</p> : null}

        <label className="field">
          <span>Alert area</span>
          <input
            type="text"
            value={areaLabel}
            onChange={(event) => setAreaLabel(event.target.value)}
            placeholder="City or metro area"
          />
        </label>

        <div className="alert-prefs-metro-chips" role="group" aria-label="Popular areas">
          {METRO_AREAS.slice(0, 6).map((area) => (
            <button
              key={area.slug}
              type="button"
              className="events-date-chip"
              onClick={() => pickMetro(area)}
            >
              {area.name}
            </button>
          ))}
        </div>

        <label className="field">
          <span>Radius</span>
          <select
            value={radiusMiles}
            onChange={(event) => setRadiusMiles(Number(event.target.value))}
          >
            {RADIUS_OPTIONS.map((miles) => (
              <option key={miles} value={miles}>
                {miles} miles
              </option>
            ))}
          </select>
        </label>

        <label className="field events-filter-checkbox">
          <input
            type="checkbox"
            checked={emailAlerts}
            onChange={(event) => setEmailAlerts(event.target.checked)}
          />
          <span>Email me when they have an event nearby</span>
        </label>

        {error ? (
          <p className="live-alert" role="alert">
            {error}
          </p>
        ) : null}

        <div className="modal-actions">
          <button type="button" className="button button-secondary" onClick={onClose}>
            Not now
          </button>
          <button type="button" className="button" disabled={saving} onClick={() => void handleSave()}>
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>
    </div>
  )
}
