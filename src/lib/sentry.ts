import * as Sentry from '@sentry/react'
import { env } from './env'

export function initSentry(): void {
  if (!env.sentryDsn) return

  Sentry.init({
    dsn: env.sentryDsn,
    environment: import.meta.env.PROD ? 'production' : 'development',
    sendDefaultPii: false,
  })
}

export { Sentry }
