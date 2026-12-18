import { useEffect, useState } from 'react'
import { listLiveTowns, type Town } from './towns'

export function useLiveTowns(): {
  towns: Town[]
  loading: boolean
  error: string | null
} {
  const [towns, setTowns] = useState<Town[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    listLiveTowns()
      .then((rows) => {
        if (!cancelled) setTowns(rows)
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load towns')
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [])

  return { towns, loading, error }
}
