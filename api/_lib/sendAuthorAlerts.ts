import { createHmac, timingSafeEqual } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { eventMatchesAuthorFollow } from './authorNormalize.js'

const MAX_EMAILS_PER_RUN = 500
const MAX_EVENTS_PER_EMAIL = 10
const SEND_DELAY_MS = 550
const ALERT_LOOKAHEAD_DAYS = 90
const RECENT_DAYS = 7

type FollowRow = { author_key: string; author_name: string }
type PrefsRow = {
  user_id: string
  area_lat: number | null
  area_lng: number | null
  radius_miles: number
  email_alerts: boolean
}
type EventRow = {
  id: string
  title: string
  people: string[]
  starts_at: string
  timezone: string
  created_at: string
  updated_at: string
  shop_id: string
  shop: {
    name: string
    city: string | null
    lat: number | null
    lng: number | null
    is_archived?: boolean
  } | null
}

export function alertsUnsubscribeToken(userId: string, secret: string): string {
  return createHmac('sha256', secret).update(userId).digest('hex')
}

export function verifyAlertsUnsubscribeToken(
  userId: string,
  token: string,
  secret: string,
): boolean {
  const expected = alertsUnsubscribeToken(userId, secret)
  try {
    const a = Buffer.from(token, 'utf8')
    const b = Buffer.from(expected, 'utf8')
    if (a.length !== b.length) return false
    return timingSafeEqual(a, b)
  } catch {
    return false
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function recentCutoffIso(): string {
  const d = new Date()
  d.setDate(d.getDate() - RECENT_DAYS)
  return d.toISOString()
}

function lookaheadEndIso(): string {
  const d = new Date()
  d.setDate(d.getDate() + ALERT_LOOKAHEAD_DAYS)
  return d.toISOString()
}

function eventListCutoffIso(): string {
  return new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString()
}

async function shopIdsWithinMiles(
  supabase: SupabaseClient,
  lat: number,
  lng: number,
  radiusMiles: number,
): Promise<Set<string>> {
  const { data, error } = await supabase.rpc('shops_within_miles', {
    center_lat: lat,
    center_lng: lng,
    radius_miles: radiusMiles,
  })
  if (error) throw error
  return new Set((data ?? []).map((row: { shop_id: string }) => row.shop_id))
}

function formatLocalDateTime(startsAt: string, timezone: string): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZone: timezone || 'America/New_York',
    }).format(new Date(startsAt))
  } catch {
    return new Date(startsAt).toLocaleString()
  }
}

export type AuthorAlertsRunSummary = {
  usersConsidered: number
  usersWithFollows: number
  followRows: number
  matchedEvents: number
  emailsSent: number
  eventsNotified: number
  skippedNoEmail: number
  skippedNoFollows: number
  errors: number
}

export async function runAuthorAlerts(options: {
  supabase: SupabaseClient
  resendApiKey: string
  siteUrl: string
  alertsSecret: string
}): Promise<AuthorAlertsRunSummary> {
  const summary: AuthorAlertsRunSummary = {
    usersConsidered: 0,
    usersWithFollows: 0,
    followRows: 0,
    matchedEvents: 0,
    emailsSent: 0,
    eventsNotified: 0,
    skippedNoEmail: 0,
    skippedNoFollows: 0,
    errors: 0,
  }

  const { data: prefRows, error: prefError } = await options.supabase
    .from('alert_preferences')
    .select('user_id, area_lat, area_lng, radius_miles, email_alerts')
    .eq('email_alerts', true)
    .not('area_lat', 'is', null)
    .not('area_lng', 'is', null)

  if (prefError) throw prefError

  const { data: eventRows, error: eventError } = await options.supabase
    .from('shop_events')
    .select(
      'id, title, people, starts_at, timezone, created_at, updated_at, shop_id, shop:shops(name, city, lat, lng, is_archived)',
    )
    .eq('status', 'published')
    .gte('starts_at', eventListCutoffIso())
    .lte('starts_at', lookaheadEndIso())

  if (eventError) throw eventError

  const recentCutoff = recentCutoffIso()
  const candidateEvents: EventRow[] = (eventRows ?? [])
    .map((row) => {
      const raw = row as Record<string, unknown>
      const shopRaw = raw.shop
      const shop = (Array.isArray(shopRaw) ? shopRaw[0] : shopRaw) as EventRow['shop']
      return {
        id: String(raw.id),
        title: String(raw.title),
        people: (raw.people as string[]) ?? [],
        starts_at: String(raw.starts_at),
        timezone: String(raw.timezone),
        created_at: String(raw.created_at),
        updated_at: String(raw.updated_at),
        shop_id: String(raw.shop_id),
        shop,
      }
    })
    .filter(
      (event) => event.created_at >= recentCutoff || event.updated_at >= recentCutoff,
    )

  for (const pref of (prefRows ?? []) as PrefsRow[]) {
    if (summary.emailsSent >= MAX_EMAILS_PER_RUN) break
    summary.usersConsidered += 1

    const lat = pref.area_lat!
    const lng = pref.area_lng!
    const shopIds = await shopIdsWithinMiles(options.supabase, lat, lng, pref.radius_miles)

    const { data: follows, error: followError } = await options.supabase
      .from('author_follows')
      .select('author_key, author_name')
      .eq('user_id', pref.user_id)

    if (followError) {
      summary.errors += 1
      continue
    }
    if (!follows?.length) {
      summary.skippedNoFollows += 1
      continue
    }
    summary.usersWithFollows += 1
    summary.followRows += follows.length

    const { data: sentRows, error: sentError } = await options.supabase
      .from('author_alerts_sent')
      .select('event_id')
      .eq('user_id', pref.user_id)

    if (sentError) {
      summary.errors += 1
      continue
    }
    const sentIds = new Set((sentRows ?? []).map((row) => row.event_id as string))

    const matched: EventRow[] = []
    for (const event of candidateEvents) {
      if (!shopIds.has(event.shop_id)) continue
      const shop = event.shop
      if (!shop || shop.is_archived) continue
      if (sentIds.has(event.id)) continue
      const hit = (follows as FollowRow[]).some((follow) =>
        eventMatchesAuthorFollow(event, follow.author_key, follow.author_name),
      )
      if (hit) matched.push(event)
    }

    matched.sort((a, b) => a.starts_at.localeCompare(b.starts_at))
    summary.matchedEvents += matched.length

    const toSend: EventRow[] = []
    const seenAuthorStartsAt = new Set<string>()
    for (const event of matched) {
      const follow = (follows as FollowRow[]).find((row) =>
        eventMatchesAuthorFollow(event, row.author_key, row.author_name),
      )
      if (!follow) continue
      const dedupeKey = `${follow.author_key}\t${event.starts_at}`
      if (seenAuthorStartsAt.has(dedupeKey)) continue
      seenAuthorStartsAt.add(dedupeKey)
      toSend.push(event)
      if (toSend.length >= MAX_EVENTS_PER_EMAIL) break
    }
    if (toSend.length === 0) continue

    const { data: userData, error: userError } = await options.supabase.auth.admin.getUserById(
      pref.user_id,
    )
    if (userError || !userData.user?.email) {
      summary.skippedNoEmail += 1
      continue
    }

    const email = userData.user.email
    const token = alertsUnsubscribeToken(pref.user_id, options.alertsSecret)
    const unsubscribeUrl = `${options.siteUrl}/api/alerts/unsubscribe?u=${encodeURIComponent(pref.user_id)}&t=${token}`
    const profileUrl = `${options.siteUrl}/profile/${pref.user_id}`

    const primaryAuthor =
      (follows as FollowRow[]).find((follow) =>
        eventMatchesAuthorFollow(toSend[0], follow.author_key, follow.author_name),
      )?.author_name ?? 'An author'

    const subject =
      toSend.length === 1
        ? `${primaryAuthor} is coming to ${toSend[0].shop?.name ?? 'a shop'}`
        : `${toSend.length} events from authors you follow`

    const lines = toSend.map((event) => {
      const author =
        (follows as FollowRow[]).find((follow) =>
          eventMatchesAuthorFollow(event, follow.author_key, follow.author_name),
        )?.author_name ?? primaryAuthor
      const when = formatLocalDateTime(event.starts_at, event.timezone)
      const city = event.shop?.city?.trim() ?? ''
      return `• ${author} — ${event.title}\n  ${event.shop?.name ?? 'Shop'}${city ? `, ${city}` : ''}\n  ${when}\n  ${options.siteUrl}/events/${event.id}`
    })

    const body = [
      ...lines,
      '',
      "You're getting this because you follow these authors on Attyc.",
      `Manage alerts: ${profileUrl}`,
      `Unsubscribe: ${unsubscribeUrl}`,
    ].join('\n')

    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${options.resendApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: 'Attyc <alerts@attyc.co>',
        to: [email],
        subject,
        text: body,
        headers: {
          'List-Unsubscribe': `<${unsubscribeUrl}>`,
          'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
        },
      }),
    })

    if (!response.ok) {
      summary.errors += 1
      continue
    }

    const sentKeys = new Set(
      toSend.map((event) => {
        const follow = (follows as FollowRow[]).find((row) =>
          eventMatchesAuthorFollow(event, row.author_key, row.author_name),
        )
        return follow ? `${follow.author_key}\t${event.starts_at}` : event.id
      }),
    )
    const insertRows = matched
      .filter((event) => {
        const follow = (follows as FollowRow[]).find((row) =>
          eventMatchesAuthorFollow(event, row.author_key, row.author_name),
        )
        if (!follow) return false
        return sentKeys.has(`${follow.author_key}\t${event.starts_at}`)
      })
      .map((event) => ({
        user_id: pref.user_id,
        event_id: event.id,
      }))
    const { error: insertError } = await options.supabase.from('author_alerts_sent').insert(insertRows)
    if (insertError) {
      summary.errors += 1
      continue
    }

    summary.emailsSent += 1
    summary.eventsNotified += toSend.length
    await sleep(SEND_DELAY_MS)
  }

  return summary
}
