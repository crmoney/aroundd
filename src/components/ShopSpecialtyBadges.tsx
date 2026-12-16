type ShopSpecialtyBadgesProps = {
  specialties: string[]
  className?: string
}

export function ShopSpecialtyBadges({ specialties, className }: ShopSpecialtyBadgesProps) {
  if (specialties.length === 0) return null

  return (
    <div className={['shop-specialty-badges', className].filter(Boolean).join(' ')}>
      {specialties.map((specialty) => (
        <span key={specialty} className="shop-meta-badge shop-meta-badge-specialty">
          {specialty}
        </span>
      ))}
    </div>
  )
}
