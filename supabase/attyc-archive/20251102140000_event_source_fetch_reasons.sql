-- Allow specific fetch failure codes (including http_NNN) on shop_event_sources.last_status.

alter table public.shop_event_sources drop constraint if exists shop_event_sources_last_status_check;

alter table public.shop_event_sources add constraint shop_event_sources_last_status_check
  check (
    last_status is null
    or last_status in (
      'ok',
      'no_events_found',
      'blocked_url',
      'robots_disallowed',
      'timeout',
      'not_supported',
      'fetch_failed',
      'rate_limited',
      'dns_not_found',
      'tls_error',
      'not_html',
      'too_large'
    )
    or last_status ~ '^http_[0-9]{3}$'
  );

notify pgrst, 'reload schema';
