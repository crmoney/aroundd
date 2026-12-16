import type { ElementType, ReactNode } from 'react'

type LiveMessageProps = {
  message?: ReactNode | null
  className?: string
  as?: ElementType
}

export function LiveStatus({
  message,
  className = 'form-help',
  as: Tag = 'p',
}: LiveMessageProps) {
  if (message == null || message === false) {
    return null
  }

  return (
    <Tag role="status" aria-live="polite" className={className}>
      {message}
    </Tag>
  )
}

export function LiveAlert({
  message,
  className = 'form-error',
  as: Tag = 'p',
}: LiveMessageProps) {
  if (message == null || message === false) {
    return null
  }

  return (
    <Tag role="alert" className={className}>
      {message}
    </Tag>
  )
}
