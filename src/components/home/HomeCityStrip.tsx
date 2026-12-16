import { useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { buildCityShopsUrl } from '../../lib/homepage'

type HomeCityStripProps = {
  cities: string[]
}

function CityStripContent({ cities }: HomeCityStripProps) {
  return (
    <>
      {cities.map((city) => (
        <span key={city} className="home-city-strip-item">
          <Link to={buildCityShopsUrl(city)} className="home-city-strip-link">
            {city}
          </Link>
          <span className="home-city-strip-separator" aria-hidden="true">
            ✦
          </span>
        </span>
      ))}
    </>
  )
}

export function HomeCityStrip({ cities }: HomeCityStripProps) {
  const viewportRef = useRef<HTMLDivElement>(null)
  const groupRef = useRef<HTMLDivElement>(null)
  const [shouldScroll, setShouldScroll] = useState(false)

  useLayoutEffect(() => {
    const viewport = viewportRef.current
    const group = groupRef.current
    if (!viewport || !group) return

    function measure() {
      if (!viewport || !group) return
      setShouldScroll(group.scrollWidth > viewport.clientWidth)
    }

    measure()

    const resizeObserver = new ResizeObserver(measure)
    resizeObserver.observe(viewport)
    resizeObserver.observe(group)

    window.addEventListener('resize', measure)

    return () => {
      resizeObserver.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [cities])

  return (
    <section
      className={`home-city-strip${shouldScroll ? ' home-city-strip--scroll' : ' home-city-strip--static'}`}
      aria-label="Cities with many shops"
    >
      <div className="site-container home-city-strip-container">
        <div ref={viewportRef} className="home-city-strip-viewport">
          <div className="home-city-strip-track">
            <div ref={groupRef} className="home-city-strip-group">
              <CityStripContent cities={cities} />
            </div>
            {shouldScroll ? (
              <div className="home-city-strip-group" aria-hidden="true">
                <CityStripContent cities={cities} />
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  )
}
