type LoadingSpinnerProps = {
  label?: string
}

export function LoadingSpinner({ label = 'Loading…' }: LoadingSpinnerProps) {
  return (
    <div className="loading-state" role="status" aria-live="polite" aria-busy="true">
      <div className="loading-spinner" aria-hidden="true" />
      <p className="loading-label">{label}</p>
    </div>
  )
}

type ShopsPageSkeletonProps = {
  viewMode: 'list' | 'map'
}

export function ShopsPageSkeleton({ viewMode }: ShopsPageSkeletonProps) {
  return (
    <div className="page-skeleton shops-page-skeleton" aria-hidden="true">
      <div className="skeleton-row skeleton-filters">
        <div className="skeleton-block skeleton-filter" />
        <div className="skeleton-block skeleton-filter" />
      </div>
      <div className="skeleton-block skeleton-toggle" />
      {viewMode === 'map' ? (
        <div className="skeleton-block skeleton-map" />
      ) : (
        <ul className="skeleton-list">
          {Array.from({ length: 4 }, (_, index) => (
            <li key={index} className="skeleton-block skeleton-shop-card" />
          ))}
        </ul>
      )}
    </div>
  )
}

export function ShopDetailSkeleton() {
  return (
    <div className="page-skeleton shop-detail-skeleton" aria-hidden="true">
      <div className="skeleton-detail-header">
        <div className="skeleton-block skeleton-detail-photo" />
        <div className="skeleton-detail-copy">
          <div className="skeleton-block skeleton-line skeleton-line-lg" />
          <div className="skeleton-block skeleton-line" />
          <div className="skeleton-block skeleton-line skeleton-line-sm" />
          <div className="skeleton-block skeleton-line skeleton-line-sm" />
        </div>
      </div>
      <div className="skeleton-block skeleton-reviews-panel" />
    </div>
  )
}
