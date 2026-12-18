-- Flag events whose people[] came from conservative title parsing (not structured imports).

alter table public.shop_events
  add column if not exists people_from_title boolean not null default false;

comment on column public.shop_events.people_from_title is
  'True when people[] was filled from title parsing; false when from structured source fields or manual entry.';

notify pgrst, 'reload schema';
