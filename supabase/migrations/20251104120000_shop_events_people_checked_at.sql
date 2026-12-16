-- Track when sync attempted a detail fetch to refill people[] (name refill cadence).

alter table public.shop_events
  add column if not exists people_checked_at timestamptz;

create index if not exists shop_events_people_refill_idx
  on public.shop_events (shop_id, people_checked_at)
  where source = 'auto';

comment on column public.shop_events.people_checked_at is
  'Set when nightly sync attempts a structured detail fetch for performer names.';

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
      'connection_reset',
      'not_html',
      'too_large'
    )
    or last_status ~ '^http_[0-9]{3}$'
  );

notify pgrst, 'reload schema';
