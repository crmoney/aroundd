-- Deleting an event source or news feed keeps what it added: the items' source link becomes null.
-- Safe to re-run. Replaces whatever foreign key already exists on these columns, because
-- 20261218120000 used "add column if not exists" and left an older constraint in place if
-- the column was already there.

do $$
declare
  fk record;
begin
  for fk in
    select con.conname
    from pg_constraint con
    join pg_attribute att on att.attrelid = con.conrelid and att.attnum = any (con.conkey)
    where con.conrelid = 'public.shop_events'::regclass
      and con.contype = 'f'
      and att.attname = 'source_id'
  loop
    execute format('alter table public.shop_events drop constraint %I', fk.conname);
  end loop;

  for fk in
    select con.conname
    from pg_constraint con
    join pg_attribute att on att.attrelid = con.conrelid and att.attnum = any (con.conkey)
    where con.conrelid = 'public.news_items'::regclass
      and con.contype = 'f'
      and att.attname = 'news_source_id'
  loop
    execute format('alter table public.news_items drop constraint %I', fk.conname);
  end loop;
end
$$;

alter table public.shop_events
  add constraint shop_events_source_id_fkey
  foreign key (source_id) references public.shop_event_sources (id) on delete set null;

alter table public.news_items
  add constraint news_items_news_source_id_fkey
  foreign key (news_source_id) references public.news_sources (id) on delete set null;

create index if not exists shop_events_source_id_idx on public.shop_events (source_id);
create index if not exists news_items_news_source_id_idx on public.news_items (news_source_id);

-- Any other table that still blocks deleting a source shows up here.
do $$
declare
  fk record;
begin
  for fk in
    select con.conrelid::regclass as tbl, con.conname, con.confdeltype
    from pg_constraint con
    where con.contype = 'f'
      and con.confrelid in ('public.shop_event_sources'::regclass, 'public.news_sources'::regclass)
      and con.conname not in ('shop_events_source_id_fkey', 'news_items_news_source_id_fkey')
  loop
    raise notice 'Other foreign key on a source table: % on % (on delete: %)', fk.conname, fk.tbl, fk.confdeltype;
  end loop;
end
$$;

-- Admins (is_moderation_admin) can read, add, change and delete sources.
alter table public.shop_event_sources enable row level security;
drop policy if exists "Admins manage event sources" on public.shop_event_sources;
create policy "Admins manage event sources" on public.shop_event_sources
  for all to authenticated
  using (public.is_moderation_admin()) with check (public.is_moderation_admin());
grant select, insert, update, delete on public.shop_event_sources to authenticated;

alter table public.news_sources enable row level security;
drop policy if exists "Admins manage news sources" on public.news_sources;
create policy "Admins manage news sources" on public.news_sources
  for all to authenticated
  using (public.is_moderation_admin()) with check (public.is_moderation_admin());
grant select, insert, update, delete on public.news_sources to authenticated;

notify pgrst, 'reload schema';
