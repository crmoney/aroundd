type IllustrationProps = {
  className?: string
}

export function BookshelfIllustration({ className }: IllustrationProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 400 240"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <rect x="0" y="0" width="400" height="240" fill="#EADFC8" />
      <rect x="24" y="40" width="26" height="170" fill="#09637E" />
      <rect x="24" y="64" width="26" height="4" fill="#F5EFE3" opacity="0.6" />
      <rect x="52" y="70" width="20" height="140" fill="#D97D55" />
      <rect x="74" y="28" width="30" height="182" fill="#1D2B30" />
      <rect x="80" y="50" width="18" height="30" fill="#E8C57A" />
      <rect x="106" y="82" width="18" height="128" fill="#7AB2B2" />
      <rect x="126" y="50" width="24" height="160" fill="#E8C57A" />
      <rect x="126" y="186" width="24" height="4" fill="#1D2B30" opacity="0.5" />
      <rect x="152" y="34" width="28" height="176" fill="#08839C" />
      <rect x="182" y="60" width="20" height="150" fill="#B0532E" />
      <rect x="204" y="90" width="26" height="120" fill="#F5EFE3" stroke="#1D2B30" strokeWidth="1.5" />
      <rect x="232" y="22" width="22" height="188" fill="#09637E" />
      <rect x="232" y="44" width="22" height="4" fill="#F5EFE3" opacity="0.6" />
      <rect x="256" y="44" width="30" height="166" fill="#7AB2B2" />
      <rect x="288" y="72" width="18" height="138" fill="#1D2B30" />
      <rect x="310" y="60" width="24" height="150" fill="#D97D55" transform="rotate(14 310 210)" />
      <rect x="338" y="196" width="46" height="14" fill="#08839C" />
      <rect x="341" y="182" width="40" height="14" fill="#E8C57A" />
      <rect x="339" y="168" width="44" height="14" fill="#B0532E" />
      <rect x="0" y="210" width="400" height="30" fill="#8A6A45" />
    </svg>
  )
}
