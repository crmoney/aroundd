type IllustrationProps = {
  className?: string
}

export function RecordCrateIllustration({ className }: IllustrationProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 400 240"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <rect x="0" y="0" width="400" height="240" fill="#E3D6BD" />
      <rect x="84" y="34" width="232" height="150" fill="#7AB2B2" stroke="#1D2B30" strokeWidth="1.5" />
      <rect x="78" y="46" width="244" height="150" fill="#E8C57A" stroke="#1D2B30" strokeWidth="1.5" />
      <circle cx="268" cy="66" r="52" fill="#1D2B30" />
      <circle cx="268" cy="66" r="16" fill="#D97D55" />
      <rect x="96" y="60" width="184" height="150" fill="#09637E" stroke="#1D2B30" strokeWidth="1.5" />
      <circle cx="188" cy="118" r="40" fill="#D97D55" />
      <circle cx="188" cy="118" r="14" fill="#F5EFE3" />
      <rect x="60" y="150" width="280" height="90" fill="#A7794B" stroke="#1D2B30" strokeWidth="1.5" />
      <rect x="170" y="172" width="60" height="16" rx="8" fill="#6E4E2E" />
      <rect x="60" y="208" width="280" height="2" fill="#6E4E2E" />
    </svg>
  )
}
