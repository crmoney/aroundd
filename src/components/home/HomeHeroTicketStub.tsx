type HomeHeroTicketStubProps = {
  className?: string
}

export function HomeHeroTicketStub({ className }: HomeHeroTicketStubProps) {
  const rootClass = className ? `home-hero-ticket ${className}` : 'home-hero-ticket'
  return (
    <div className={rootClass}>
      <div className="home-hero-ticket-perf" aria-hidden="true" />
      <div className="home-hero-ticket-body">
        <p className="home-hero-ticket-date">THURSDAY</p>
        <p className="home-hero-ticket-line">Author signing · 7pm</p>
      </div>
    </div>
  )
}
