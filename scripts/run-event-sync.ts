import 'dotenv/config'
import { runEventSync, type SyncRunSummary } from '../api/_lib/eventSync.js'
import { DEFAULT_MAX_AI_CALLS, runNewsSync, type NewsRunSummary } from '../api/_lib/newsSync.js'
import { getServiceSupabase } from '../api/_lib/supabaseAdmin.js'
import { sendSyncReportEmail } from '../api/_lib/syncReport.js'

function parsePositiveInt(name: string, fallback: number): number {
  const raw = process.env[name]?.trim()
  const parsed = raw ? Number.parseInt(raw, 10) : fallback
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback
}

function parseIdList(name: string): string[] | undefined {
  const ids = (process.env[name] ?? '')
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
  return ids.length > 0 ? ids : undefined
}

function redactSecrets(value: unknown): unknown {
  if (value === null || value === undefined) return value
  if (Array.isArray(value)) return value.map(redactSecrets)
  if (typeof value !== 'object') return value

  const out: Record<string, unknown> = {}
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (/secret|token|password|authorization|apikey|api_key|service_role|supabase_key/i.test(key)) {
      out[key] = '[redacted]'
      continue
    }
    out[key] = redactSecrets(entry)
  }
  return out
}

function serializeError(err: unknown): Record<string, unknown> {
  if (err && (typeof err === 'object' || err instanceof Error)) {
    const raw = JSON.parse(JSON.stringify(err, Object.getOwnPropertyNames(err))) as Record<string, unknown>
    return redactSecrets(raw) as Record<string, unknown>
  }
  return { message: String(err) }
}

function eventTotals(summary: SyncRunSummary) {
  return {
    sourcesChecked: summary.sourcesChecked,
    sourcesScheduled: summary.sourcesScheduled,
    addedPending: summary.addedPending,
    addedPublished: summary.addedPublished,
    updated: summary.updated,
    skippedDuplicate: summary.skippedDuplicate,
    skippedWrongCity: summary.skippedWrongCity,
    saveErrors: summary.saveErrors,
    failedSources: summary.failedSources.length,
  }
}

function newsTotals(summary: NewsRunSummary) {
  return {
    sourcesChecked: summary.sourcesChecked,
    sourcesScheduled: summary.sourcesScheduled,
    aiCalls: summary.aiCalls,
    aiCallLimit: summary.aiCallLimit,
    addedPending: summary.addedPending,
    addedPublished: summary.addedPublished,
    skippedIrrelevant: summary.skippedIrrelevant,
    saveErrors: summary.saveErrors,
    aiErrors: summary.aiErrors,
    failedSources: summary.failedSources.length,
  }
}

async function main(): Promise<void> {
  const eventBudgetSeconds = parsePositiveInt('SYNC_TIME_BUDGET_SECONDS', 900)
  const newsBudgetSeconds = parsePositiveInt('NEWS_TIME_BUDGET_SECONDS', 300)
  const maxAiCalls = parsePositiveInt('NEWS_MAX_AI_CALLS', DEFAULT_MAX_AI_CALLS)
  const eventSourceIds = parseIdList('SYNC_SOURCE_IDS')
  const newsSourceIds = parseIdList('NEWS_SOURCE_IDS')
  const runEvents = !newsSourceIds || Boolean(eventSourceIds)
  const runNews = !eventSourceIds || Boolean(newsSourceIds)
  const startedAt = Date.now()

  const supabase = getServiceSupabase()
  const crashes: string[] = []
  let events: SyncRunSummary | null = null
  let news: NewsRunSummary | null = null

  if (runEvents) {
    console.info(`Event sync starting (budget ${eventBudgetSeconds}s)`)
    try {
      events = await runEventSync(supabase, {
        deadlineMs: eventBudgetSeconds * 1000,
        sourceIds: eventSourceIds,
        parallelSources: eventSourceIds ? 1 : 6,
        onSourceComplete: ({ index, total, label, result, elapsedMs }) => {
          const problems = [
            result.saveErrors > 0 ? `save errors ${result.saveErrors}` : null,
            result.detailFetchWarnings > 0 ? `detail warnings ${result.detailFetchWarnings}` : null,
          ]
            .filter(Boolean)
            .join(', ')
          console.info(
            `[events ${index}/${total}] ${label} — ${result.status}, found ${result.foundCount}, ` +
              `pending +${result.addedPending}, published +${result.addedPublished}, updated ${result.updated}` +
              `${problems ? `, ${problems}` : ''} (${elapsedMs}ms)`,
          )
        },
      })
      console.info(JSON.stringify({ events: eventTotals(events) }, null, 2))
    } catch (error) {
      crashes.push(`Event sync: ${error instanceof Error ? error.message : String(error)}`)
      console.error('Event sync crashed:', JSON.stringify(serializeError(error), null, 2))
    }
  }

  if (runNews) {
    console.info(`News sync starting (budget ${newsBudgetSeconds}s, up to ${maxAiCalls} AI calls)`)
    try {
      news = await runNewsSync(supabase, {
        deadlineMs: newsBudgetSeconds * 1000,
        sourceIds: newsSourceIds,
        maxAiCalls,
        onSourceComplete: ({ index, total, name, result }) => {
          console.info(
            `[news ${index}/${total}] ${name} — ${result.status}, items ${result.foundCount}, new ${result.newCount}, ` +
              `AI calls ${result.aiCalls}, pending +${result.addedPending}, published +${result.addedPublished}, ` +
              `not relevant ${result.skippedIrrelevant}, errors ${result.saveErrors + result.aiErrors}`,
          )
        },
      })
      console.info(JSON.stringify({ news: newsTotals(news) }, null, 2))
    } catch (error) {
      crashes.push(`News sync: ${error instanceof Error ? error.message : String(error)}`)
      console.error('News sync crashed:', JSON.stringify(serializeError(error), null, 2))
    }
  }

  try {
    await sendSyncReportEmail(events, news, crashes)
  } catch (emailError) {
    console.error('Sync report email failed:', JSON.stringify(serializeError(emailError), null, 2))
  }

  console.info(`Sync finished in ${Math.round((Date.now() - startedAt) / 1000)}s`)
  process.exitCode = crashes.length > 0 ? 1 : 0
}

main().catch((error) => {
  console.error('Sync run crashed:', JSON.stringify(serializeError(error), null, 2))
  process.exitCode = 1
})
