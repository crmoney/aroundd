-- Event source URLs for nightly sync + shop_events provenance (already applied in hosted DB; record only).

create table public.shop_event_sources (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  url text not null check (url ~ '^https?://\S+$' and char_length(url) <= 500),
  active boolean not null default true,
  last_checked_at timestamptz,
  last_status text check (last_status in ('ok','no_events_found','blocked_url','robots_disallowed','timeout','not_supported','fetch_failed','rate_limited')),
  last_error text check (last_error is null or char_length(last_error) <= 500),
  last_found_count int,
  consecutive_failures int not null default 0,
  created_at timestamptz not null default now(),
  unique (shop_id, url)
);

alter table public.shop_event_sources enable row level security;
create policy "Admins manage event sources" on public.shop_event_sources
  for all to authenticated
  using (public.is_moderation_admin()) with check (public.is_moderation_admin());
grant select, insert, update, delete on public.shop_event_sources to authenticated;
grant select, insert, update, delete on public.shop_event_sources to service_role;

grant select, insert, update, delete on public.shop_events to service_role;

alter table public.shop_events
  add column source text not null default 'manual' check (source in ('manual','link_import','auto')),
  add column source_url text check (source_url is null or char_length(source_url) <= 500),
  add column external_id text check (external_id is null or char_length(external_id) <= 300),
  add column edited_manually boolean not null default false,
  add column last_seen_at timestamptz;

drop index if exists shop_events_shop_external_uidx;
alter table public.shop_events add constraint shop_events_shop_external_key unique (shop_id, external_id);

alter table public.shop_events drop constraint shop_events_status_check;
alter table public.shop_events add constraint shop_events_status_check
  check (status in ('published','cancelled','hidden'));

drop policy if exists "Public can read shop events" on public.shop_events;
drop policy if exists "Anyone can view events" on public.shop_events;
create policy "Public can view visible events" on public.shop_events
  for select to anon using (status <> 'hidden');
create policy "Signed-in users can view visible events" on public.shop_events
  for select to authenticated using (status <> 'hidden' or public.is_moderation_admin());

notify pgrst, 'reload schema';
