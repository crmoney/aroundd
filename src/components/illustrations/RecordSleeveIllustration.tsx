type IllustrationProps = {
  className?: string
}

export function RecordSleeveIllustration({ className }: IllustrationProps) {
  return (
    <svg className={className} viewBox="0 0 256 244" aria-hidden="true">
      <circle cx="176" cy="76" r="66" fill="#1D2B30" />
      <circle cx="176" cy="76" r="46" fill="none" stroke="#3A4A50" strokeWidth="2" />
      <circle cx="176" cy="76" r="18" fill="#E8C57A" />
      <circle cx="176" cy="76" r="3" fill="#1D2B30" />
      <rect x="10" y="30" width="180" height="190" rx="4" fill="#09637E" stroke="#1D2B30" strokeWidth="2" />
      <circle cx="100" cy="125" r="52" fill="#D97D55" />
      <circle cx="100" cy="125" r="26" fill="#F5EFE3" />
    </svg>
  )
}
