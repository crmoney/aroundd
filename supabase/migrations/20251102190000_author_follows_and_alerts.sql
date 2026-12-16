-- Author follows, alert preferences, and alert send dedupe (record only — matches live DB).

create table public.author_follows (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  author_name text not null,
  author_key text not null,
  created_at timestamptz not null default now(),
  unique (user_id, author_key)
);

create index author_follows_author_key_idx on public.author_follows (author_key);

create table public.alert_preferences (
  user_id uuid primary key references auth.users (id) on delete cascade,
  area_label text,
  area_lat double precision,
  area_lng double precision,
  radius_miles integer not null default 25
    check (radius_miles > 0 and radius_miles <= 100),
  email_alerts boolean not null default false,
  updated_at timestamptz not null default now()
);

create table public.author_alerts_sent (
  user_id uuid not null references auth.users (id) on delete cascade,
  event_id uuid not null references public.shop_events (id) on delete cascade,
  sent_at timestamptz not null default now(),
  primary key (user_id, event_id)
);

create index author_alerts_sent_sent_at_idx on public.author_alerts_sent (sent_at);

alter table public.author_follows enable row level security;
alter table public.alert_preferences enable row level security;
alter table public.author_alerts_sent enable row level security;

create policy "Users read own author follows"
  on public.author_follows for select
  using (auth.uid() = user_id);

create policy "Users insert own author follows"
  on public.author_follows for insert
  with check (auth.uid() = user_id);

create policy "Users delete own author follows"
  on public.author_follows for delete
  using (auth.uid() = user_id);

create policy "Users read own alert preferences"
  on public.alert_preferences for select
  using (auth.uid() = user_id);

create policy "Users insert own alert preferences"
  on public.alert_preferences for insert
  with check (auth.uid() = user_id);

create policy "Users update own alert preferences"
  on public.alert_preferences for update
  using (auth.uid() = user_id);

create policy "Users read own author alerts sent"
  on public.author_alerts_sent for select
  using (auth.uid() = user_id);

grant select, insert, delete on public.author_follows to authenticated;
grant select, insert, update on public.alert_preferences to authenticated;
grant select on public.author_alerts_sent to authenticated;

notify pgrst, 'reload schema';
