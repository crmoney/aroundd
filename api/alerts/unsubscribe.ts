import type { VercelRequest, VercelResponse } from '@vercel/node'
import { verifyAlertsUnsubscribeToken } from '../_lib/sendAuthorAlerts.js'
import { getServiceSupabase } from '../_lib/supabaseAdmin.js'

function htmlPage(message: string, siteUrl: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Author alerts · Attyc</title>
  <style>
    body { font-family: system-ui, sans-serif; max-width: 32rem; margin: 3rem auto; padding: 0 1rem; line-height: 1.5; }
    a { color: #09637e; }
  </style>
</head>
<body>
  <p>${message}</p>
  <p><a href="${siteUrl}/events">Browse events</a> · <a href="${siteUrl}/profile/edit">Your profile</a></p>
</body>
</html>`
}

function siteUrl(): string {
  return (
    process.env.SITE_URL?.trim() ||
    process.env.VITE_SITE_URL?.trim() ||
    'https://attyc.co'
  ).replace(/\/+$/, '')
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const userId = typeof req.query.u === 'string' ? req.query.u.trim() : ''
  const token = typeof req.query.t === 'string' ? req.query.t.trim() : ''
  const secret = process.env.ALERTS_SECRET?.trim()

  if (!userId || !token || !secret) {
    res.status(400).send(htmlPage('Invalid unsubscribe link.', siteUrl()))
    return
  }

  if (!verifyAlertsUnsubscribeToken(userId, token, secret)) {
    res.status(403).send(htmlPage('Invalid unsubscribe link.', siteUrl()))
    return
  }

  if (req.method === 'POST') {
    const body = typeof req.body === 'string' ? req.body : ''
    if (!body.includes('List-Unsubscribe=One-Click')) {
      res.status(400).send(htmlPage('Invalid unsubscribe request.', siteUrl()))
      return
    }
  } else if (req.method !== 'GET') {
    res.status(405).send('Method not allowed')
    return
  }

  try {
    const supabase = getServiceSupabase()
    const { error } = await supabase
      .from('alert_preferences')
      .update({ email_alerts: false, updated_at: new Date().toISOString() })
      .eq('user_id', userId)

    if (error) {
      res.status(500).send(htmlPage('Something went wrong. Try again from your profile.', siteUrl()))
      return
    }

    res
      .status(200)
      .setHeader('Content-Type', 'text/html; charset=utf-8')
      .send(
        htmlPage(
          "You're unsubscribed from author alerts. You can turn them back on anytime in your profile.",
          siteUrl(),
        ),
      )
  } catch {
    res.status(500).send(htmlPage('Something went wrong. Try again from your profile.', siteUrl()))
  }
}
