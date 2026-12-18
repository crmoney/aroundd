import type { SyncRunSummary } from './eventSync.js'
import type { NewsRunSummary } from './newsSync.js'

const DEFAULT_REPORT_EMAIL = 'hello@createmoney.co'

export function syncReportRecipients(): string[] {
  const raw = process.env.SYNC_REPORT_EMAIL?.trim() || DEFAULT_REPORT_EMAIL
  return raw
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
}

export function buildSyncReport(
  events: SyncRunSummary | null,
  news: NewsRunSummary | null,
  crashes: string[] = [],
): { subject: string; text: string } {
  const siteUrl = (process.env.SITE_URL?.trim() || process.env.VITE_SITE_URL?.trim() || '').replace(/\/+$/, '')
  const link = (path: string) => (siteUrl ? `${siteUrl}${path}` : path)

  const pending = (events?.addedPending ?? 0) + (news?.addedPending ?? 0)
  const errorCount =
    (events ? events.failedSources.length + events.saveErrors : 0) +
    (news ? news.failedSources.length + news.saveErrors + news.aiErrors : 0) +
    crashes.length

  const lines: string[] = []
  if (crashes.length > 0) {
    lines.push('Sync steps that crashed:', ...crashes.map((message) => `- ${message}`), '')
  }

  if (events) {
    lines.push(
      'EVENTS',
      `Sources checked: ${events.sourcesChecked} of ${events.sourcesScheduled}`,
      `New pending events: ${events.addedPending}`,
      `New published events: ${events.addedPublished}`,
      `Updated: ${events.updated}`,
      `Skipped as duplicates: ${events.skippedDuplicate}`,
      `Skipped (wrong city): ${events.skippedWrongCity}`,
      `Events that failed to save: ${events.saveErrors}`,
      `Failed sources: ${events.failedSources.length}`,
      ...events.failedSources.map(
        (row) => `- ${row.url}: ${row.status}${row.error ? ` (${row.error})` : ''}`,
      ),
      '',
    )
  }

  if (news) {
    lines.push(
      'NEWS',
      `Feeds checked: ${news.sourcesChecked} of ${news.sourcesScheduled}`,
      `AI calls: ${news.aiCalls} of ${news.aiCallLimit}${news.aiCallLimitReached ? ' (limit reached)' : ''}`,
      `New pending news: ${news.addedPending}`,
      `New published news: ${news.addedPublished}`,
      `Skipped as not relevant: ${news.skippedIrrelevant}`,
      `Items that failed to save: ${news.saveErrors}`,
      `AI errors: ${news.aiErrors}`,
      `Failed feeds: ${news.failedSources.length}`,
      ...news.failedSources.map(
        (row) => `- ${row.url}: ${row.status}${row.error ? ` (${row.error})` : ''}`,
      ),
      '',
    )
  }

  lines.push(`Review queue: ${link('/admin/review')}`, `Sources: ${link('/admin/sources')}`)

  const newPublished = (events?.addedPublished ?? 0) + (news?.addedPublished ?? 0)
  return {
    subject: `aroundd sync: ${pending} to review, ${newPublished} published, ${errorCount} errors`,
    text: lines.join('\n'),
  }
}

export async function sendSyncReportEmail(
  events: SyncRunSummary | null,
  news: NewsRunSummary | null,
  crashes: string[] = [],
): Promise<void> {
  const report = buildSyncReport(events, news, crashes)
  const apiKey = process.env.RESEND_API_KEY?.trim()
  const from = process.env.EMAIL_FROM?.trim()
  if (!apiKey || !from) {
    console.info(
      `Sync report email skipped (${!apiKey ? 'no RESEND_API_KEY' : 'no EMAIL_FROM'}): ${report.subject}`,
    )
    return
  }

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from,
      to: syncReportRecipients(),
      subject: report.subject,
      text: report.text,
    }),
  })
  if (!response.ok) {
    const detail = await response.text().catch(() => '')
    throw new Error(`Resend returned ${response.status}: ${detail.slice(0, 300)}`)
  }
}
