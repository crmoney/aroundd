import { Link } from 'react-router-dom'
import { authorSlug } from '../../lib/authorNormalize'

type AuthorNameLinkProps = {
  name: string
  className?: string
}

export function AuthorNameLink({ name, className }: AuthorNameLinkProps) {
  const trimmed = name.trim()
  const slug = authorSlug(trimmed)
  if (!slug) return <span className={className}>{name}</span>

  return (
    <Link to={`/authors/${slug}`} className={className}>
      {trimmed}
    </Link>
  )
}
