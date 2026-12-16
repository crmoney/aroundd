type IllustrationProps = {
  className?: string
}

export function StarburstIllustration({ className }: IllustrationProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M12 1 L14 9 L22 6 L16 12 L22 18 L14 15 L12 23 L10 15 L2 18 L8 12 L2 6 L10 9 Z"
        fill="currentColor"
      />
    </svg>
  )
}
