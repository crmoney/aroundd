import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { AuthPrompt } from '../components/AuthPrompt'
import { LiveAlert, LiveStatus } from '../components/LiveMessage'
import { PageMeta } from '../components/PageMeta'
import { PassportCoverCard } from '../components/PassportCoverCard'
import { PassportPageWatermark } from '../components/PassportPageWatermark'
import { Stamp } from '../components/Stamp'
import { ShopMetaBadges } from '../components/ShopMetaBadges'
import { useAuth } from '../lib/auth'
import { VisitPhotoThumbnail } from '../components/VisitPhotoThumbnail'
import {
  chunkPassportStamps,
  computePassportStats,
  formatPassportPageMonth,
  getJournalPreview,
  getPassportSaves,
  getPassportVisits,
  groupPassportSavesByCity,
  groupPassportVisitsByCity,
  unsaveShop,
  visitHasJournalContent,
  type PassportSave,
  type PassportVisit,
} from '../lib/passport'
import { formatPassportNumber, formatStampDate, pluralizeStat } from '../lib/stampUtils'
import { getDisplayName, getProfile } from '../lib/profiles'

type PassportTab = 'stamps' | 'journal' | 'want-to-go'

type PassportPageData = {
  city: string
  visits: PassportVisit[]
  pageNumber: number
}

type PageSide = 'left' | 'right'

type PassportPageSlot =
  | {
      kind: 'city'
      city: string
      visits: PassportVisit[]
      pageNumber: number
      showNextStamp: boolean
      side: PageSide
    }
  | {
      kind: 'blank'
      pageNumber: number
      side: PageSide
    }

const STAMPS_PER_PAGE = 6

function useMobilePassportLayout() {
  const [isMobile, setIsMobile] = useState(false)

  useEffect(() => {
    const media = window.matchMedia('(max-width: 767px)')
    const update = () => setIsMobile(media.matches)
    update()
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])

  return isMobile
}

function NextStampPlaceholder() {
  return (
    <div className="passport-next-stamp">
      <svg viewBox="0 0 200 200" aria-hidden="true">
        <circle
          cx="100"
          cy="100"
          r="78"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeDasharray="7 6"
        />
        <text
          x="100"
          y="98"
          textAnchor="middle"
          fill="currentColor"
          fontSize="11"
          fontFamily="var(--font-mono)"
          fontWeight="500"
        >
          Your next
        </text>
        <text
          x="100"
          y="112"
          textAnchor="middle"
          fill="currentColor"
          fontSize="11"
          fontFamily="var(--font-mono)"
          fontWeight="500"
        >
          stamp
        </text>
      </svg>
    </div>
  )
}

function PassportStat({ label }: { label: string }) {
  return (
    <div className="passport-stat">
      <span className="passport-stat-label">{label}</span>
    </div>
  )
}

function PassportPagePanel({ slot }: { slot: PassportPageSlot }) {
  const sideClass =
    slot.side === 'left' ? 'passport-spread-page-left' : 'passport-spread-page-right'

  if (slot.kind === 'blank') {
    return (
      <article
        className={`passport-spread-page passport-spread-page-blank ${sideClass}`}
        aria-hidden="true"
      >
        <PassportPageWatermark />
        <span className="passport-page-number">{slot.pageNumber}</span>
      </article>
    )
  }

  const showPlaceholder = slot.showNextStamp && slot.visits.length < STAMPS_PER_PAGE

  return (
    <article className={`passport-spread-page ${sideClass}`}>
      <PassportPageWatermark />
      <div className="passport-page-body">
        <header className="passport-page-header">
          <div>
            <h3 className="passport-page-city">{slot.city}</h3>
            <p className="passport-page-month">{formatPassportPageMonth(slot.visits)}</p>
          </div>
        </header>
        <div className="passport-stamps-grid">
          {slot.visits.map((visit) => (
            <Link
              key={visit.id}
              to={`/passport/visits/${visit.id}`}
              className="passport-stamp-link"
              aria-label={`${visit.shop.name}, ${slot.city}`}
            >
              <Stamp
                shopId={visit.shop_id}
                shopName={visit.shop.name}
                city={visit.shop.city ?? slot.city}
                shopType={visit.shop.shop_type}
                date={visit.visited_on}
                size={180}
              />
            </Link>
          ))}
          {showPlaceholder ? <NextStampPlaceholder key="next-stamp" /> : null}
        </div>
      </div>
      <span className="passport-page-number">{slot.pageNumber}</span>
    </article>
  )
}

function spreadToSlots(
  spreadPages: PassportPageData[],
  lastPageNumber: number,
): PassportPageSlot[] {
  const [left, right] = spreadPages
  const slots: PassportPageSlot[] = []

  if (left) {
    slots.push({
      kind: 'city',
      city: left.city,
      visits: left.visits,
      pageNumber: left.pageNumber,
      showNextStamp:
        left.pageNumber === lastPageNumber && left.visits.length < STAMPS_PER_PAGE,
      side: 'left',
    })
  }

  if (right) {
    slots.push({
      kind: 'city',
      city: right.city,
      visits: right.visits,
      pageNumber: right.pageNumber,
      showNextStamp: false,
      side: 'right',
    })
  } else if (left) {
    slots.push({
      kind: 'blank',
      pageNumber: left.pageNumber + 1,
      side: 'right',
    })
  }

  return slots
}

function PassportSpread({
  spreadPages,
  lastPageNumber,
}: {
  spreadPages: PassportPageData[]
  lastPageNumber: number
}) {
  const slots = spreadToSlots(spreadPages, lastPageNumber)

  return (
    <div className="passport-spread">
      {slots.map((slot) => (
        <PassportPagePanel key={`${slot.kind}-${slot.pageNumber}-${slot.side}`} slot={slot} />
      ))}
    </div>
  )
}

function PassportMobilePager({
  spreads,
  lastPageNumber,
}: {
  spreads: PassportPageData[][]
  lastPageNumber: number
}) {
  const allSlots = spreads.flatMap((spreadPages) => spreadToSlots(spreadPages, lastPageNumber))
  const [pageIndex, setPageIndex] = useState(0)

  useEffect(() => {
    setPageIndex((current) => Math.min(current, Math.max(allSlots.length - 1, 0)))
  }, [allSlots.length])

  if (allSlots.length === 0) return null

  const slot = allSlots[pageIndex]

  return (
    <div className="passport-mobile-pager">
      <div className="passport-mobile-page">
        <PassportPagePanel slot={slot} />
      </div>
      <div className="passport-mobile-nav" aria-label="Passport pages">
        <button
          type="button"
          className="button button-secondary passport-mobile-nav-button"
          disabled={pageIndex === 0}
          onClick={() => setPageIndex((index) => index - 1)}
        >
          Previous
        </button>
        <span className="passport-mobile-nav-status">
          Page {pageIndex + 1} of {allSlots.length}
        </span>
        <button
          type="button"
          className="button button-secondary passport-mobile-nav-button"
          disabled={pageIndex >= allSlots.length - 1}
          onClick={() => setPageIndex((index) => index + 1)}
        >
          Next
        </button>
      </div>
    </div>
  )
}

function PassportJournalList({ visits }: { visits: PassportVisit[] }) {
  if (visits.length === 0) {
    return (
      <div className="passport-empty">
        <p>Your journal is empty. After your next visit, write down what you found.</p>
      </div>
    )
  }

  return (
    <ul className="passport-journal-list">
      {visits.map((visit) => {
        const hasContent = visitHasJournalContent(visit)
        const preview = getJournalPreview(visit.journal)
        const cardPath = hasContent
          ? `/passport/visits/${visit.id}`
          : `/passport/visits/${visit.id}/write`

        return (
          <li key={visit.id}>
            <Link to={cardPath} className="passport-journal-card">
              <div className="passport-journal-card-body">
                <time className="passport-journal-date" dateTime={visit.visited_on}>
                  {formatStampDate(visit.visited_on)}
                </time>
                <h3 className="passport-journal-shop">{visit.shop.name}</h3>
                {hasContent ? (
                  <>
                    {preview ? (
                      <p className="passport-journal-preview">{preview}</p>
                    ) : null}
                    {visit.best_find?.trim() ? (
                      <p className="passport-journal-best-find">{visit.best_find}</p>
                    ) : null}
                  </>
                ) : (
                  <span className="passport-journal-write-link">Write about this visit</span>
                )}
              </div>
              {visit.photo_path ? (
                <VisitPhotoThumbnail
                  photoPath={visit.photo_path}
                  alt=""
                  className="passport-journal-thumb"
                />
              ) : null}
            </Link>
          </li>
        )
      })}
    </ul>
  )
}

function PassportSavesList({
  saves,
  onRemove,
  removingId,
}: {
  saves: PassportSave[]
  onRemove: (shopId: string) => void
  removingId: string | null
}) {
  const grouped = groupPassportSavesByCity(saves)

  return (
    <div className="passport-saves">
      {[...grouped.entries()].map(([city, citySaves]) => (
        <section key={city} className="passport-saves-city">
          <h3 className="passport-saves-city-name">{city}</h3>
          <ul className="passport-saves-list">
            {citySaves.map((save) => (
              <li key={save.shop_id} className="passport-save-item">
                <div className="passport-save-item-main">
                  <Link to={`/shops/${save.shop_id}`} className="passport-save-shop-link">
                    {save.shop.name}
                  </Link>
                  <ShopMetaBadges shopType={save.shop.shop_type} inventory={save.shop.inventory} />
                </div>
                <button
                  type="button"
                  className="button button-secondary passport-save-remove"
                  disabled={removingId === save.shop_id}
                  onClick={() => onRemove(save.shop_id)}
                >
                  {removingId === save.shop_id ? 'Removing…' : 'Remove'}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}

function buildPassportPages(visitsByCity: Map<string, PassportVisit[]>): PassportPageData[] {
  const pages: PassportPageData[] = []
  let pageCounter = 0

  for (const [city, cityVisits] of visitsByCity.entries()) {
    for (const pageVisits of chunkPassportStamps(cityVisits, STAMPS_PER_PAGE)) {
      pageCounter += 1
      pages.push({ city, visits: pageVisits, pageNumber: pageCounter })
    }
  }

  return pages
}

function chunkSpreads(pages: PassportPageData[]): PassportPageData[][] {
  if (pages.length === 0) return []

  let ordered = pages
  const lastPage = pages[pages.length - 1]

  if (
    pages.length > 1 &&
    pages.length % 2 === 0 &&
    lastPage.visits.length < STAMPS_PER_PAGE
  ) {
    ordered = pages.slice(0, -1)
    const spreads = pairPages(ordered)
    spreads.push([lastPage])
    return spreads
  }

  return pairPages(ordered)
}

function pairPages(pages: PassportPageData[]): PassportPageData[][] {
  const spreads: PassportPageData[][] = []
  for (let index = 0; index < pages.length; index += 2) {
    spreads.push(pages.slice(index, index + 2))
  }
  return spreads
}

export function PassportPage() {
  const { user, loading: authLoading } = useAuth()
  const isMobilePassport = useMobilePassportLayout()
  const [tab, setTab] = useState<PassportTab>('stamps')
  const [displayName, setDisplayName] = useState('Anonymous')
  const [visits, setVisits] = useState<PassportVisit[]>([])
  const [saves, setSaves] = useState<PassportSave[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [removingId, setRemovingId] = useState<string | null>(null)

  useEffect(() => {
    if (!user) return

    let cancelled = false
    setLoading(true)
    setError(null)

    Promise.all([getProfile(user.id), getPassportVisits(user.id), getPassportSaves(user.id)])
      .then(([profile, passportVisits, passportSaves]) => {
        if (cancelled) return
        setDisplayName(getDisplayName(profile))
        setVisits(passportVisits)
        setSaves(passportSaves)
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load passport')
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [user])

  async function handleRemoveSave(shopId: string) {
    if (!user) return

    setRemovingId(shopId)
    setError(null)

    try {
      await unsaveShop(user.id, shopId)
      setSaves((current) => current.filter((save) => save.shop_id !== shopId))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove saved shop')
    } finally {
      setRemovingId(null)
    }
  }

  if (authLoading) {
    return (
      <section className="page passport-page">
        <LiveStatus message="Checking sign-in status…" />
      </section>
    )
  }

  if (!user) {
    return (
      <section className="page passport-page">
        <PageMeta
          title="Passport | Attyc"
          description="Your private Attyc passport of shop visits and stamps."
          path="/passport"
          noIndex
          noFollow
        />
        <Link to="/" className="back-link">
          &larr; Back home
        </Link>
        <AuthPrompt
          title="Sign in to view your passport"
          description="Log the shops you've visited and save places you want to go."
        />
      </section>
    )
  }

  const stats = computePassportStats(visits, saves)
  const pages = buildPassportPages(groupPassportVisitsByCity(visits))
  const spreads = chunkSpreads(pages)
  const lastPageNumber = pages[pages.length - 1]?.pageNumber ?? 0

  return (
    <section className="page passport-page">
      <PageMeta
        title="Passport | Attyc"
        description="Your private Attyc passport of shop visits and stamps."
        path="/passport"
        noIndex
        noFollow
      />

      <header className="passport-header">
        <PassportCoverCard passportNumber={formatPassportNumber(user.id)} />
        <div className="passport-header-copy">
          <div className="passport-header-title-row">
            <h1>{displayName}&apos;s passport</h1>
            <span className="passport-private-badge">Private · only you</span>
          </div>
          <div className="passport-stats">
            <PassportStat label={pluralizeStat(stats.stampCount, 'Stamp')} />
            <PassportStat label={pluralizeStat(stats.shopCount, 'Shop')} />
            <PassportStat label={pluralizeStat(stats.cityCount, 'City')} />
            <PassportStat label={pluralizeStat(stats.stateCount, 'State')} />
            <PassportStat
              label={
                stats.wantToGoCount === 1
                  ? '1 Want to go'
                  : `${stats.wantToGoCount} Want to go`
              }
            />
          </div>
        </div>
      </header>

      <nav className="passport-tabs" aria-label="Passport sections">
        <div className="passport-tabs-inner" role="tablist">
          <button
            type="button"
            role="tab"
            id="passport-tab-stamps"
            aria-selected={tab === 'stamps'}
            aria-controls="passport-panel-stamps"
            className={tab === 'stamps' ? 'passport-tab passport-tab-active' : 'passport-tab'}
            onClick={() => setTab('stamps')}
          >
            Stamps
          </button>
          <button
            type="button"
            role="tab"
            id="passport-tab-journal"
            aria-selected={tab === 'journal'}
            aria-controls="passport-panel-journal"
            className={tab === 'journal' ? 'passport-tab passport-tab-active' : 'passport-tab'}
            onClick={() => setTab('journal')}
          >
            Journal
          </button>
          <button
            type="button"
            role="tab"
            id="passport-tab-want-to-go"
            aria-selected={tab === 'want-to-go'}
            aria-controls="passport-panel-want-to-go"
            className={
              tab === 'want-to-go' ? 'passport-tab passport-tab-active' : 'passport-tab'
            }
            onClick={() => setTab('want-to-go')}
          >
            Want to go
          </button>
        </div>
      </nav>

      {loading ? (
        <LiveStatus message="Loading passport…" />
      ) : error ? (
        <LiveAlert message={error} />
      ) : tab === 'stamps' ? (
        <div
          id="passport-panel-stamps"
          role="tabpanel"
          aria-labelledby="passport-tab-stamps"
          className="passport-panel"
        >
          {visits.length === 0 ? (
            <div className="passport-empty">
              <p>Your first stamp is waiting. Find a shop and tap Been here.</p>
              <Link to="/shops" className="button">
                Browse shops
              </Link>
            </div>
          ) : isMobilePassport ? (
            <PassportMobilePager spreads={spreads} lastPageNumber={lastPageNumber} />
          ) : (
            <div className="passport-spreads">
              {spreads.map((spreadPages, index) => (
                <PassportSpread
                  key={`spread-${index}`}
                  spreadPages={spreadPages}
                  lastPageNumber={lastPageNumber}
                />
              ))}
            </div>
          )}
        </div>
      ) : tab === 'journal' ? (
        <div
          id="passport-panel-journal"
          role="tabpanel"
          aria-labelledby="passport-tab-journal"
          className="passport-panel"
        >
          <PassportJournalList visits={visits} />
        </div>
      ) : (
        <div
          id="passport-panel-want-to-go"
          role="tabpanel"
          aria-labelledby="passport-tab-want-to-go"
          className="passport-panel"
        >
          {saves.length === 0 ? (
            <div className="passport-empty">
              <p>Nothing saved yet.</p>
            </div>
          ) : (
            <PassportSavesList saves={saves} onRemove={handleRemoveSave} removingId={removingId} />
          )}
        </div>
      )}
    </section>
  )
}
