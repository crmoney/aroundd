-- Town-wide event sources, review queue, and news feeds.
-- Written to be safe to re-run: every change is guarded, so parts already applied are skipped.

-- shop_events -----------------------------------------------------------------

alter table public.shop_events alter column shop_id drop not null;
alter table public.shop_events add column if not exists town text;
alter table public.shop_events add column if not exists venue_name text;
alter table public.shop_events add column if not exists venue_address text;
alter table public.shop_events add column if not exists source_id uuid
  references public.shop_event_sources (id) on delete set null;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'shop_events_source_external_key') then
    alter table public.shop_events
      add constraint shop_events_source_external_key unique (source_id, external_id);
  end if;
end
$$;

-- 'pending' status (column may be an enum or text with a check constraint).
do $$
begin
  if exists (select 1 from pg_type where typname = 'shop_event_status') then
    alter type public.shop_event_status add value if not exists 'pending';
  end if;
  if exists (select 1 from pg_constraint where conname = 'shop_events_status_check') then
    alter table public.shop_events drop constraint shop_events_status_check;
    alter table public.shop_events add constraint shop_events_status_check
      check (status::text in ('published', 'cancelled', 'hidden', 'pending'));
  end if;
end
$$;

update public.shop_events e
set town = s.town
from public.shops s
where e.shop_id = s.id and e.town is null and s.town is not null;

create index if not exists shop_events_town_starts_at_idx on public.shop_events (town, starts_at);
create index if not exists shop_events_status_created_idx on public.shop_events (status, created_at);

-- Pending and hidden events are only visible to admins.
drop policy if exists "Public can view visible events" on public.shop_events;
create policy "Public can view visible events" on public.shop_events
  for select to anon using (status::text in ('published', 'cancelled'));
drop policy if exists "Signed-in users can view visible events" on public.shop_events;
create policy "Signed-in users can view visible events" on public.shop_events
  for select to authenticated
  using (status::text in ('published', 'cancelled') or public.is_moderation_admin());

-- shop_event_sources ----------------------------------------------------------

alter table public.shop_event_sources alter column shop_id drop not null;
alter table public.shop_event_sources add column if not exists town text;
alter table public.shop_event_sources add column if not exists kind text not null default 'venue_page';
alter table public.shop_event_sources add column if not exists label text;
alter table public.shop_event_sources add column if not exists auto_publish boolean not null default false;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'shop_event_sources_kind_check') then
    alter table public.shop_event_sources add constraint shop_event_sources_kind_check
      check (kind in ('venue_page', 'calendar_feed', 'town_calendar'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'shop_event_sources_place_or_town_check') then
    alter table public.shop_event_sources add constraint shop_event_sources_place_or_town_check
      check (shop_id is not null or town is not null);
  end if;
end
$$;

-- news_sources ----------------------------------------------------------------

create table if not exists public.news_sources (
  id uuid primary key default gen_random_uuid(),
  town text not null,
  name text not null check (char_length(name) <= 200),
  feed_url text not null check (feed_url ~ '^https?://\S+$' and char_length(feed_url) <= 500),
  kind text not null default 'rss' check (kind in ('rss')),
  auto_publish boolean not null default false,
  active boolean not null default true,
  last_checked_at timestamptz,
  last_status text,
  last_error text check (last_error is null or char_length(last_error) <= 500),
  last_found_count int,
  consecutive_failures int not null default 0,
  created_at timestamptz not null default now(),
  unique (town, feed_url)
);

alter table public.news_sources enable row level security;
drop policy if exists "Admins manage news sources" on public.news_sources;
create policy "Admins manage news sources" on public.news_sources
  for all to authenticated
  using (public.is_moderation_admin()) with check (public.is_moderation_admin());
grant select, insert, update, delete on public.news_sources to authenticated;
grant select, insert, update, delete on public.news_sources to service_role;

-- news_items ------------------------------------------------------------------

alter table public.news_items add column if not exists news_source_id uuid
  references public.news_sources (id) on delete set null;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'news_items_town_source_url_key') then
    alter table public.news_items add constraint news_items_town_source_url_key unique (town, source_url);
  end if;
  if exists (select 1 from pg_constraint where conname = 'news_items_status_check') then
    alter table public.news_items drop constraint news_items_status_check;
    alter table public.news_items add constraint news_items_status_check
      check (status in ('published', 'hidden', 'pending'));
  end if;
end
$$;

notify pgrst, 'reload schema';
