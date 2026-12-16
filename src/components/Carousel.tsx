import {
  Children,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'

export type CarouselControlsApi = {
  canGoPrev: boolean
  canGoNext: boolean
  onPrev: () => void
  onNext: () => void
  showArrows: boolean
}

type CarouselProps = {
  ariaLabel: string
  children: ReactNode
  arrowsPlacement?: 'inline' | 'external'
  onControlsChange?: (controls: CarouselControlsApi | null) => void
}

// Breakpoints use the carousel viewport's clientWidth (not window.innerWidth).
// Home favorites live inside .home-page-body { max-width: 960px }, so the viewport
// tops out around ~800px even on wide monitors — thresholds must reflect that cap.
function getSlidesVisible(viewportWidth: number): number {
  if (viewportWidth >= 768) return 4
  if (viewportWidth >= 360) return 2
  return 1
}

function getViewportContentWidth(viewport: HTMLElement): number {
  const style = getComputedStyle(viewport)
  const paddingLeft = Number.parseFloat(style.paddingLeft) || 0
  const paddingRight = Number.parseFloat(style.paddingRight) || 0
  return viewport.clientWidth - paddingLeft - paddingRight
}

export function Carousel({
  ariaLabel,
  children,
  arrowsPlacement = 'inline',
  onControlsChange,
}: CarouselProps) {
  const items = Children.toArray(children)
  const viewportRef = useRef<HTMLDivElement>(null)
  const trackRef = useRef<HTMLDivElement>(null)
  const [currentIndex, setCurrentIndex] = useState(0)
  const [slidesVisible, setSlidesVisible] = useState(1)

  const maxIndex = Math.max(0, items.length - slidesVisible)
  const canGoPrev = currentIndex > 0
  const canGoNext = currentIndex < maxIndex
  const showArrows = items.length > slidesVisible

  const syncIndexFromScroll = useCallback(() => {
    const viewport = viewportRef.current
    const track = trackRef.current
    const firstSlide = track?.children[0] as HTMLElement | undefined
    if (!viewport || !track || !firstSlide) return

    const gap = Number.parseFloat(getComputedStyle(track).columnGap || getComputedStyle(track).gap) || 0
    const step = firstSlide.offsetWidth + gap
    if (step <= 0) return

    const nextIndex = Math.min(Math.max(0, Math.round(viewport.scrollLeft / step)), maxIndex)
    setCurrentIndex(nextIndex)
  }, [maxIndex])

  const scrollToIndex = useCallback(
    (index: number) => {
      const viewport = viewportRef.current
      const track = trackRef.current
      const firstSlide = track?.children[0] as HTMLElement | undefined
      if (!viewport || !track || !firstSlide) return

      const gap = Number.parseFloat(getComputedStyle(track).columnGap || getComputedStyle(track).gap) || 0
      const step = firstSlide.offsetWidth + gap
      const clampedIndex = Math.min(Math.max(0, index), maxIndex)

      viewport.scrollTo({
        left: clampedIndex * step,
        behavior: 'smooth',
      })
      setCurrentIndex(clampedIndex)
    },
    [maxIndex],
  )

  useLayoutEffect(() => {
    const viewport = viewportRef.current
    const track = trackRef.current
    if (!viewport || !track) return

    function applySlideWidths() {
      const vp = viewportRef.current
      const tr = trackRef.current
      if (!vp || !tr) return

      const contentWidth = getViewportContentWidth(vp)
      const visible = getSlidesVisible(contentWidth)
      setSlidesVisible(visible)

      const gap = Number.parseFloat(getComputedStyle(tr).columnGap || getComputedStyle(tr).gap) || 0
      const slideWidth = (contentWidth - (visible - 1) * gap) / visible

      for (const slide of tr.children) {
        ;(slide as HTMLElement).style.flex = `0 0 ${slideWidth}px`
      }

      setCurrentIndex((index) => Math.min(index, Math.max(0, items.length - visible)))
    }

    applySlideWidths()

    const resizeObserver = new ResizeObserver(applySlideWidths)
    resizeObserver.observe(viewport)
    window.addEventListener('resize', applySlideWidths)

    return () => {
      resizeObserver.disconnect()
      window.removeEventListener('resize', applySlideWidths)
    }
  }, [items.length])

  useEffect(() => {
    setCurrentIndex((index) => Math.min(index, maxIndex))
  }, [maxIndex])

  useEffect(() => {
    const viewport = viewportRef.current
    if (!viewport) return

    let scrollTimer: number | undefined

    function handleScroll() {
      window.clearTimeout(scrollTimer)
      scrollTimer = window.setTimeout(syncIndexFromScroll, 80)
    }

    viewport.addEventListener('scroll', handleScroll, { passive: true })
    return () => {
      viewport.removeEventListener('scroll', handleScroll)
      window.clearTimeout(scrollTimer)
    }
  }, [syncIndexFromScroll])

  useEffect(() => {
    if (arrowsPlacement !== 'external' || !onControlsChange) return

    onControlsChange({
      showArrows,
      canGoPrev,
      canGoNext,
      onPrev: () => scrollToIndex(currentIndex - 1),
      onNext: () => scrollToIndex(currentIndex + 1),
    })

    return () => onControlsChange(null)
  }, [
    arrowsPlacement,
    onControlsChange,
    showArrows,
    canGoPrev,
    canGoNext,
    currentIndex,
    scrollToIndex,
  ])

  const showInlineArrows = showArrows && arrowsPlacement === 'inline'
  const carouselClassName = [
    'carousel',
    showInlineArrows ? '' : ' carousel-no-arrows',
    arrowsPlacement === 'external' ? ' carousel-external-controls' : '',
  ]
    .join('')
    .trim()

  if (items.length === 0) return null

  return (
    <div className={carouselClassName} aria-label={ariaLabel}>
      {showInlineArrows ? (
        <button
          type="button"
          className="carousel-arrow carousel-arrow-prev"
          aria-label="Show previous items"
          disabled={!canGoPrev}
          onClick={() => scrollToIndex(currentIndex - 1)}
        >
          <span aria-hidden="true">&larr;</span>
        </button>
      ) : null}

      <div className="carousel-viewport" ref={viewportRef}>
        <div className="carousel-track" ref={trackRef}>
          {items.map((item, index) => (
            <div key={index} className="carousel-slide">
              {item}
            </div>
          ))}
        </div>
      </div>

      {showInlineArrows ? (
        <button
          type="button"
          className="carousel-arrow carousel-arrow-next"
          aria-label="Show next items"
          disabled={!canGoNext}
          onClick={() => scrollToIndex(currentIndex + 1)}
        >
          <span aria-hidden="true">&rarr;</span>
        </button>
      ) : null}
    </div>
  )
}
