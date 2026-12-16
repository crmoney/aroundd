type IllustrationProps = {
  className?: string
}

export function PriceStickerIllustration({ className }: IllustrationProps) {
  return (
    <div className={className} aria-hidden="true">
      <span className="home-collage-sticker-label">USED LP</span>
      <span className="home-collage-sticker-price">$8</span>
    </div>
  )
}
