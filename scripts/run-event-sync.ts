import 'dotenv/config'
import { runEventSync, sendSyncSummaryEmail, type SyncRunSummary } from '../api/_lib/eventSync.js'
import { getServiceSupabase } from '../api/_lib/supabaseAdmin.js'

function parseBudgetSeconds(): number {
  const raw = process.env.SYNC_TIME_BUDGET_SECONDS?.trim()
  const parsed = raw ? Number.parseInt(raw, 10) : 1200
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1200
}

function redactSecrets(value: unknown): unknown {
  if (value === null || value === undefined) return value
  if (Array.isArray(value)) return value.map(redactSecrets)
  if (typeof value !== 'object') return value

  const out: Record<string, unknown> = {}
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (/secret|token|password|authorization|apikey|service_role|supabase_key/i.test(key)) {
      out[key] = '[redacted]'
      continue
    }
    out[key] = redactSecrets(entry)
  }
  return out
}

function serializeError(err: unknown): Record<string, unknown> {
  if (err && (typeof err === 'object' || err instanceof Error)) {
    const raw = JSON.parse(
      JSON.stringify(err, Object.getOwnPropertyNames(err)),
    ) as Record<string, unknown>
    return redactSecrets(raw) as Record<string, unknown>
  }
  return { message: String(err) }
}

function buildRunSummary(summary: SyncRunSummary, totalSources: number, elapsedSeconds: number) {
  const ok = summary.sourceResults.filter(
    (row) => row.status === 'ok' || row.status === 'no_events_found',
  ).length
  const failed = summary.failedSources.length
  const rateLimited = summary.sourceResults.filter((row) => row.status === 'rate_limited').length

  return {
    sourcesChecked: summary.sourceResults.length,
    sourcesScheduled: totalSources,
    ok,
    failed,
    rate_limited: rateLimited,
    added: summary.added,
    updated: summary.updated,
    cancelled: summary.cancelled,
    skippedWrongCity: summary.skippedWrongCity,
    detailFetchWarnings: summary.sourceResults.reduce(
      (total, row) => total + (row.detailFetchWarnings ?? 0),
      0,
    ),
    elapsedSeconds,
  }
}

function parseSourceIds(): string[] | undefined {
  const raw = process.env.SYNC_SOURCE_IDS?.trim()
  if (!raw) return undefined
  const ids = raw
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
  return ids.length > 0 ? ids : undefined
}

async function main(): Promise<void> {
  const budgetSeconds = parseBudgetSeconds()
  const deadlineMs = budgetSeconds * 1000
  const startedAt = Date.now()

  const supabase = getServiceSupabase()

  const { count, error: countError } = await supabase
    .from('shop_event_sources')
    .select('id', { count: 'exact', head: true })
    .eq('active', true)

  if (countError) throw countError

  const sourceIds = parseSourceIds()
  const totalActive = sourceIds?.length ?? count ?? 0
  console.info(
    sourceIds
      ? `Syncing ${sourceIds.length} selected source(s) (budget ${budgetSeconds}s)`
      : `Syncing ${totalActive} active sources (budget ${budgetSeconds}s)`,
  )

  const summary = await runEventSync(supabase, {
    deadlineMs,
    sourceIds,
    parallelSources: sourceIds ? 1 : 6,
    onSourceComplete: ({ index, total, shopName, result, elapsedMs }) => {
      const warnings =
        result.detailFetchWarnings > 0 ? `, detail warnings ${result.detailFetchWarnings}` : ''
      console.info(
        `[${index}/${total}] ${shopName} — ${result.status}, found ${result.foundCount}, added ${result.added}, updated ${result.updated}${warnings} (${elapsedMs}ms)`,
      )
    },
  })

  try {
    await sendSyncSummaryEmail(summary)
  } catch (emailError) {
    console.error('Event sync summary email failed:', JSON.stringify(serializeError(emailError), null, 2))
  }

  const elapsedSeconds = Math.round((Date.now() - startedAt) / 1000)
  const finalSummary = buildRunSummary(summary, totalActive, elapsedSeconds)
  console.info(JSON.stringify(finalSummary, null, 2))
  process.exitCode = 0
}

main().catch((error) => {
  console.error('Event sync run crashed:', JSON.stringify(serializeError(error), null, 2))
  process.exitCode = 1
})
