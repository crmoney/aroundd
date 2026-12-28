import type { SupabaseClient } from '@supabase/supabase-js'
import { AnthropicError, askAnthropicText, parseModelJsonObject } from './anthropic.js'
import { RobotsCache } from './eventReader.js'
import { readFeed, type FeedItem } from './feedReader.js'
import { isFetchFailureReason, resolveFetchFailure } from './fetchErrors.js'
import { htmlToPlainText } from './plainText.js'

export const NEWS_CATEGORIES = [
  'development',
  'road_closure',
  'opening',
  'closing',
  'community',
  'other',
] as const

export type NewsCategory = (typeof NEWS_CATEGORIES)[number]

export const DEFAULT_MAX_AI_CALLS = 150
const RECENT_DAYS = 7
/** Newest items first; anything past this per feed waits for the next run. */
const MAX_ITEMS_PER_FEED = 40
const AI_CALL_TIMEOUT_MS = 30_000
const MIN_AI_CALL_MS = 5_000

export type NewsSourceRow = {
  id: string
  town: string
  name: string
  feed_url: string
  auto_publish: boolean
  active: boolean
  consecutive_failures: number
}

export type NewsSourceResult = {
  sourceId: string
  status: string
  error: string | null
  foundCount: number
  newCount: number
  aiCalls: number
  addedPending: number
  addedPublished: number
  skippedIrrelevant: number
  saveErrors: number
  aiErrors: number
}

export type NewsRunSummary = {
  sourcesScheduled: number
  sourcesChecked: number
  aiCalls: number
  aiCallLimit: number
  aiCallLimitReached: boolean
  addedPending: number
  addedPublished: number
  skippedIrrelevant: number
  saveErrors: number
  aiErrors: number
  failedSources: Array<{ sourceId: string; status: string; url: string; error: string | null }>
  sourceResults: NewsSourceResult[]
}

export type RunNewsSyncOptions = {
  sourceIds?: string[]
  deadlineMs?: number
  maxAiCalls?: number
  onSourceComplete?: (progress: { index: number; total: number; name: string; result: NewsSourceResult }) => void
}

export type NewsJudgement = {
  relevant: boolean
  category: NewsCategory
  title: string
  summary: string
  expires_on: string | null
}

type TownInfo = { name: string; state: string; timezone: string | null }

function isoDateInZone(date: Date, timezone: string | null): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone || 'America/New_York',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date)
  } catch {
    return date.toISOString().slice(0, 10)
  }
}

export function buildNewsPrompt(town: TownInfo, item: FeedItem, today: string): string {
  return [
    `You screen local news for aroundd, a guide for residents and visitors of ${town.name}, ${town.state}.`,
    `Today is ${today}.`,
    '',
    'Decide whether this feed item is useful local news for people in that town. Relevant means:',
    '- new developments, construction or redevelopment projects',
    '- road, bridge or park closures and detours',
    '- business openings and closings',
    '- community happenings (festivals, markets, public meetings about local projects, new services)',
    '',
    'Not relevant: crime, courts, politics and elections, obituaries, national or world news, sports results,',
    `opinion pieces, ads, and anything that is not about ${town.name}.`,
    '',
    'Feed item (title, link and the feed snippet only):',
    `Title: ${item.title}`,
    `Link: ${item.link}`,
    `Snippet: ${item.snippet || '(none)'}`,
    '',
    'Reply with JSON only, no prose, in this exact shape:',
    '{"relevant": true|false, "category": "development"|"road_closure"|"opening"|"closing"|"community"|"other",',
    ' "title": "short clear headline, under 90 characters",',
    ' "summary": "1-3 sentences in your own words",',
    ' "expires_on": "YYYY-MM-DD" or null}',
    '',
    'Rules for title and summary: write them fresh in your own words. Never copy a sentence or long phrase',
    'from the title or snippet. Only state facts present in the item; do not guess details.',
    'expires_on: for closures and other temporary items, the last day it applies if known; otherwise null.',
  ].join('\n')
}

function cleanText(value: unknown, max: number): string {
  return typeof value === 'string' ? htmlToPlainText(value).slice(0, max).trim() : ''
}

export function validateNewsJudgement(value: Record<string, unknown> | null, today: string): NewsJudgement | null {
  if (!value || typeof value.relevant !== 'boolean') return null
  const category = (NEWS_CATEGORIES as readonly string[]).includes(String(value.category))
    ? (value.category as NewsCategory)
    : 'other'
  const title = cleanText(value.title, 140)
  const summary = cleanText(value.summary, 700)
  const expiresRaw = typeof value.expires_on === 'string' ? value.expires_on.trim() : ''
  const expires_on = /^\d{4}-\d{2}-\d{2}$/.test(expiresRaw) && expiresRaw >= today ? expiresRaw : null
  if (value.relevant && (!title || !summary)) return null
  return { relevant: value.relevant, category, title, summary, expires_on }
}

function words(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean)
}

/** True when `candidate` repeats a run of `runLength` consecutive words from `source`. */
export function copiesLongRun(candidate: string, source: string, runLength = 8): boolean {
  const sourceWords = words(source)
  if (sourceWords.length < runLength) return false
  const runs = new Set<string>()
  for (let i = 0; i + runLength <= sourceWords.length; i += 1) {
    runs.add(sourceWords.slice(i, i + runLength).join(' '))
  }
  const candidateWords = words(candidate)
  for (let i = 0; i + runLength <= candidateWords.length; i += 1) {
    if (runs.has(candidateWords.slice(i, i + runLength).join(' '))) return true
  }
  return false
}

async function loadSavedLinks(supabase: SupabaseClient, town: string, links: string[]): Promise<Set<string>> {
  const saved = new Set<string>()
  for (let i = 0; i < links.length; i += 50) {
    const chunk = links.slice(i, i + 50)
    const { data, error } = await supabase
      .from('news_items')
      .select('source_url')
      .eq('town', town)
      .in('source_url', chunk)
    if (error) throw error
    for (const row of data ?? []) saved.add(String(row.source_url))
  }
  return saved
}

async function updateNewsSourceRow(
  supabase: SupabaseClient,
  id: string,
  patch: Record<string, unknown>,
): Promise<void> {
  const { error } = await supabase.from('news_sources').update(patch).eq('id', id)
  if (error) {
    console.error('Failed to update news_sources row:', { sourceId: id, error: error.message })
  }
}

function emptyResult(sourceId: string): NewsSourceResult {
  return {
    sourceId,
    status: 'ok',
    error: null,
    foundCount: 0,
    newCount: 0,
    aiCalls: 0,
    addedPending: 0,
    addedPublished: 0,
    skippedIrrelevant: 0,
    saveErrors: 0,
    aiErrors: 0,
  }
}

type AiBudget = { used: number; limit: number }

async function syncNewsSource(
  supabase: SupabaseClient,
  source: NewsSourceRow,
  town: TownInfo,
  robots: RobotsCache,
  budget: AiBudget,
  deadline: number,
): Promise<NewsSourceResult> {
  const result = emptyResult(source.id)
  const nowIso = new Date().toISOString()

  let items: FeedItem[]
  try {
    items = await readFeed(source.feed_url, robots)
  } catch (err) {
    const { reason, note } = resolveFetchFailure(err)
    result.status = isFetchFailureReason(reason) ? reason : 'fetch_failed'
    result.error = note
    console.error('News feed read failed:', { sourceId: source.id, status: result.status, error: note })
    await updateNewsSourceRow(supabase, source.id, {
      last_checked_at: nowIso,
      last_status: result.status,
      last_error: note.slice(0, 500),
      last_found_count: 0,
      consecutive_failures: source.consecutive_failures + 1,
    })
    return result
  }

  result.foundCount = items.length
  const cutoff = Date.now() - RECENT_DAYS * 24 * 60 * 60 * 1000
  const recent = items
    .filter((item) => item.publishedAt && item.publishedAt.getTime() >= cutoff)
    .sort((a, b) => (b.publishedAt?.getTime() ?? 0) - (a.publishedAt?.getTime() ?? 0))
    .slice(0, MAX_ITEMS_PER_FEED)

  const saved = await loadSavedLinks(supabase, source.town, recent.map((item) => item.link))
  const fresh = recent.filter((item) => !saved.has(item.link))
  result.newCount = fresh.length
  if (items.length === 0) result.status = 'no_items_found'

  const today = isoDateInZone(new Date(), town.timezone)
  for (const item of fresh) {
    const remainingMs = deadline - Date.now()
    if (budget.used >= budget.limit || remainingMs < MIN_AI_CALL_MS) break

    budget.used += 1
    result.aiCalls += 1
    let judgement: NewsJudgement | null
    try {
      const raw = await askAnthropicText(buildNewsPrompt(town, item, today), {
        maxTokens: 400,
        timeoutMs: Math.min(AI_CALL_TIMEOUT_MS, remainingMs),
      })
      judgement = validateNewsJudgement(parseModelJsonObject(raw), today)
    } catch (err) {
      result.aiErrors += 1
      console.error('News AI call failed:', {
        sourceId: source.id,
        link: item.link,
        error: err instanceof Error ? err.message : String(err),
      })
      if (err instanceof AnthropicError && err.code === 'not_configured') break
      continue
    }
    if (!judgement) {
      result.aiErrors += 1
      console.error('News AI returned unusable JSON:', { sourceId: source.id, link: item.link })
      continue
    }
    if (!judgement.relevant) {
      result.skippedIrrelevant += 1
      continue
    }

    const copied =
      copiesLongRun(judgement.summary, `${item.title} ${item.snippet}`) ||
      copiesLongRun(judgement.title, item.snippet, 10)
    const status = source.auto_publish && !copied ? 'published' : 'pending'
    const { data, error } = await supabase
      .from('news_items')
      .upsert(
        {
          town: source.town,
          title: judgement.title,
          summary: judgement.summary,
          category: judgement.category,
          source_name: source.name,
          source_url: item.link,
          published_on: isoDateInZone(item.publishedAt ?? new Date(), town.timezone),
          expires_on: judgement.expires_on,
          status,
          news_source_id: source.id,
        },
        { onConflict: 'town,source_url', ignoreDuplicates: true },
      )
      .select('id')

    if (error) {
      result.saveErrors += 1
      console.error('News insert failed:', {
        sourceId: source.id,
        link: item.link,
        code: error.code,
        error: error.message,
      })
      continue
    }
    if ((data ?? []).length > 0) {
      if (status === 'published') result.addedPublished += 1
      else result.addedPending += 1
    }
  }

  const problems = [
    result.saveErrors > 0 ? `${result.saveErrors} item(s) could not be saved` : null,
    result.aiErrors > 0 ? `${result.aiErrors} AI call(s) failed` : null,
  ].filter(Boolean)
  await updateNewsSourceRow(supabase, source.id, {
    last_checked_at: nowIso,
    last_status: result.status,
    last_error: problems.length > 0 ? problems.join('; ') : null,
    last_found_count: items.length,
    consecutive_failures: 0,
  })
  return result
}

export async function runNewsSync(
  supabase: SupabaseClient,
  options: RunNewsSyncOptions = {},
): Promise<NewsRunSummary> {
  const deadline = Date.now() + (options.deadlineMs ?? 45_000)
  const limit = Math.max(0, options.maxAiCalls ?? DEFAULT_MAX_AI_CALLS)
  const budget: AiBudget = { used: 0, limit }
  const robots = new RobotsCache()

  let query = supabase
    .from('news_sources')
    .select('id, town, name, feed_url, auto_publish, active, consecutive_failures')
    .eq('active', true)
    .order('last_checked_at', { ascending: true, nullsFirst: true })
  if (options.sourceIds?.length) query = query.in('id', options.sourceIds)

  const [{ data: sources, error }, { data: towns, error: townsError }] = await Promise.all([
    query,
    supabase.from('towns').select('slug, name, state, timezone'),
  ])
  if (error) throw error
  if (townsError) throw townsError

  const townBySlug = new Map((towns ?? []).map((row) => [String(row.slug), row as TownInfo]))
  const rows = (sources ?? []) as NewsSourceRow[]
  const summary: NewsRunSummary = {
    sourcesScheduled: rows.length,
    sourcesChecked: 0,
    aiCalls: 0,
    aiCallLimit: limit,
    aiCallLimitReached: false,
    addedPending: 0,
    addedPublished: 0,
    skippedIrrelevant: 0,
    saveErrors: 0,
    aiErrors: 0,
    failedSources: [],
    sourceResults: [],
  }

  for (const source of rows) {
    if (Date.now() >= deadline || budget.used >= budget.limit) break
    const town = townBySlug.get(source.town) ?? { name: source.town, state: '', timezone: null }

    let result: NewsSourceResult
    try {
      result = await syncNewsSource(supabase, source, town, robots, budget, deadline)
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      console.error('News source sync failed:', { sourceId: source.id, error: message })
      result = { ...emptyResult(source.id), status: 'fetch_failed', error: message.slice(0, 500) }
      await updateNewsSourceRow(supabase, source.id, {
        last_checked_at: new Date().toISOString(),
        last_status: 'fetch_failed',
        last_error: message.slice(0, 500),
        consecutive_failures: source.consecutive_failures + 1,
      })
    }

    summary.sourceResults.push(result)
    summary.sourcesChecked += 1
    summary.addedPending += result.addedPending
    summary.addedPublished += result.addedPublished
    summary.skippedIrrelevant += result.skippedIrrelevant
    summary.saveErrors += result.saveErrors
    summary.aiErrors += result.aiErrors
    if (result.status !== 'ok' && result.status !== 'no_items_found') {
      summary.failedSources.push({
        sourceId: source.id,
        status: result.status,
        url: source.feed_url,
        error: result.error,
      })
    }
    options.onSourceComplete?.({
      index: summary.sourcesChecked,
      total: rows.length,
      name: source.name,
      result,
    })
  }

  summary.aiCalls = budget.used
  summary.aiCallLimitReached = budget.used >= budget.limit && limit > 0
  console.info(`News sync AI calls: ${budget.used} of ${limit}`)
  return summary
}
