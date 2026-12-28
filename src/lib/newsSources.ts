import { assertSupabaseConfigured } from './env'
import { deleteResultError, postAdminSync, type SourceCheckResponse } from './eventSources'
import { supabase } from './supabase'

export type NewsSource = {
  id: string
  town: string
  name: string
  feed_url: string
  kind: 'rss'
  auto_publish: boolean
  active: boolean
  last_checked_at: string | null
  last_status: string | null
  last_error: string | null
  last_found_count: number | null
  consecutive_failures: number
}

export type NewsSourceInput = {
  town: string
  name: string
  feedUrl: string
  autoPublish: boolean
}

const NEWS_SOURCE_SELECT =
  'id, town, name, feed_url, kind, auto_publish, active, last_checked_at, last_status, last_error, last_found_count, consecutive_failures'

export async function listNewsSources(): Promise<NewsSource[]> {
  assertSupabaseConfigured()
  const { data, error } = await supabase
    .from('news_sources')
    .select(NEWS_SOURCE_SELECT)
    .order('town')
    .order('name')
  if (error) throw error
  return (data ?? []) as NewsSource[]
}

export async function createNewsSource(input: NewsSourceInput): Promise<void> {
  assertSupabaseConfigured()
  const { error } = await supabase.from('news_sources').insert({
    town: input.town,
    name: input.name.trim(),
    feed_url: input.feedUrl.trim(),
    kind: 'rss',
    auto_publish: input.autoPublish,
    active: true,
  })
  if (error) throw error
}

export async function updateNewsSource(
  id: string,
  patch: Partial<{ active: boolean; auto_publish: boolean }>,
): Promise<void> {
  assertSupabaseConfigured()
  const { error } = await supabase.from('news_sources').update(patch).eq('id', id)
  if (error) throw error
}

export async function deleteNewsSource(id: string): Promise<void> {
  assertSupabaseConfigured()
  const { data, error } = await supabase.from('news_sources').delete().eq('id', id).select('id')
  const failure = deleteResultError(error, data, 'Failed to delete news feed')
  if (failure) throw failure
}

export type SyncNewsSourceSummary = {
  sourcesChecked: number
  aiCalls: number
  addedPending: number
  addedPublished: number
  skippedIrrelevant: number
  saveErrors: number
  aiErrors: number
}

export function syncNewsSourceNow(sourceId: string): Promise<SourceCheckResponse<SyncNewsSourceSummary>> {
  return postAdminSync<SyncNewsSourceSummary>('/api/sync-news-source', sourceId)
}
