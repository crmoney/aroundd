/**
 * Plain-language text for a source's last_status code. Dependency-free so the admin
 * page and the API describe a check the same way.
 */

const MESSAGES: Record<string, string> = {
  ok: 'Working.',
  no_events_found: 'Checked, but no upcoming events were found on this page.',
  no_items_found: 'Checked, but the feed had no new items.',
  timeout: 'Took too long. Try again later.',
  rate_limited: 'The site is limiting requests right now. Try again later.',
  robots_disallowed: 'This site asks automated readers to stay away from this page. Use Quick Add instead.',
  blocked_url: "This address can't be checked. Make sure it's a public http(s) link.",
  dns_not_found: "The website address doesn't exist. Check the URL.",
  tls_error: "The site's security certificate didn't check out. Try again later.",
  connection_reset: 'The site dropped the connection. Try again later.',
  not_html: "This link isn't a web page or calendar feed.",
  not_supported: "No events could be read from this page. Try the site's calendar (.ics) link, or use Quick Add.",
  too_large: 'The page is too large to read.',
  fetch_failed: "Couldn't reach the site. Try again later.",
}

export function friendlySourceStatus(status: string | null | undefined): string {
  if (!status) return 'Not checked yet.'
  const known = MESSAGES[status]
  if (known) return known

  const http = status.match(/^http_(\d{3})$/)
  if (http) {
    const code = Number.parseInt(http[1], 10)
    if (code === 401 || code === 403) return 'This site blocks automatic reading. Use Quick Add instead.'
    if (code === 404 || code === 410) return 'Page not found. Check the URL.'
    if (code === 429) return MESSAGES.rate_limited
    if (code >= 500) return `The site had an error (HTTP ${code}). Try again later.`
    return `The site refused the request (HTTP ${code}).`
  }

  return 'The check failed. Try again later.'
}

/** True for statuses where the check itself worked, even if nothing new turned up. */
export function isHealthySourceStatus(status: string | null | undefined): boolean {
  return status === 'ok' || status === 'no_events_found' || status === 'no_items_found'
}
