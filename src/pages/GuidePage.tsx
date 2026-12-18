import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import ReactMarkdown from 'react-markdown'
import { LiveAlert, LiveStatus } from '../components/LiveMessage'
import { PageMeta } from '../components/PageMeta'
import { getPublishedGuide, type Guide } from '../lib/hubContent'
import { getTownBySlug, type Town } from '../lib/towns'

export function GuidePage() {
  const { townSlug, guideSlug } = useParams()
  const [town, setTown] = useState<Town | null>(null)
  const [guide, setGuide] = useState<Guide | null>(null)
  const guideKey = `${townSlug ?? ''}/${guideSlug ?? ''}`
  const [loadedKey, setLoadedKey] = useState<string | null>(null)
  const loading = loadedKey !== guideKey
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!townSlug || !guideSlug) return
    let cancelled = false

    Promise.all([getTownBySlug(townSlug), getPublishedGuide(townSlug, guideSlug)])
      .then(([loadedTown, loadedGuide]) => {
        if (cancelled) return
        setError(null)
        setTown(loadedTown)
        setGuide(loadedGuide)
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load guide')
      })
      .finally(() => {
        if (!cancelled) setLoadedKey(`${townSlug}/${guideSlug}`)
      })

    return () => {
      cancelled = true
    }
  }, [townSlug, guideSlug])

  if (loading) {
    return (
      <section className="page">
        <LiveStatus message="Loading guide…" />
      </section>
    )
  }

  if (error || !town || !guide) {
    return (
      <section className="page">
        <PageMeta
          title="Guide not found | aroundd"
          description="This guide could not be found."
          path={`/${townSlug ?? ''}/guides/${guideSlug ?? ''}`}
          noIndex
        />
        <Link to={townSlug ? `/${townSlug}` : '/'} className="back-link">
          Back
        </Link>
        <h1>Guide not found</h1>
        {error ? <LiveAlert message={error} /> : <p className="lead">This guide is not published.</p>}
      </section>
    )
  }

  return (
    <article className="page">
      <PageMeta
        title={`${guide.title} | ${town.name} | aroundd`}
        description={guide.subtitle || guide.title}
        path={`/${town.slug}/guides/${guide.slug}`}
      />
      <Link to={`/${town.slug}`} className="back-link">
        {town.name}
      </Link>
      <h1>{guide.title}</h1>
      {guide.subtitle ? <p className="lead">{guide.subtitle}</p> : null}
      <div className="guide-body">
        <ReactMarkdown>{guide.body}</ReactMarkdown>
      </div>
    </article>
  )
}
