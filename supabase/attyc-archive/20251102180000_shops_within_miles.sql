create or replace function public.shops_within_miles(
  center_lat double precision,
  center_lng double precision,
  radius_miles double precision default 25
)
returns table (shop_id uuid)
language sql stable
set search_path = public
as $$
  with params as (
    select least(greatest(radius_miles, 0), 100) as r
  ),
  bounds as (
    select
      center_lat + (p.r / 69.0) as north,
      center_lat - (p.r / 69.0) as south,
      center_lng + (p.r / (69.0 * greatest(cos(radians(center_lat)), 0.01))) as east,
      center_lng - (p.r / (69.0 * greatest(cos(radians(center_lat)), 0.01))) as west,
      p.r
    from params p
  )
  select s.id as shop_id
  from public.shops s
  cross join bounds b
  where s.is_closed = false
    and s.is_archived = false
    and s.lat is not null and s.lng is not null
    and s.lat between b.south and b.north
    and s.lng between b.west and b.east
    and (3958.8 * 2 * asin(sqrt(
          power(sin(radians(s.lat - center_lat) / 2), 2)
          + cos(radians(center_lat)) * cos(radians(s.lat))
            * power(sin(radians(s.lng - center_lng) / 2), 2)
        ))) <= b.r;
$$;

create or replace function public.count_published_events_near(
  p_lat double precision,
  p_lng double precision,
  p_radius_miles double precision default 25,
  p_starts_after timestamptz default null,
  p_starts_before timestamptz default null
)
returns bigint
language sql stable
set search_path = public
as $$
  select count(*)::bigint
  from public.shop_events se
  join public.shops_within_miles(p_lat, p_lng, p_radius_miles) sw on sw.shop_id = se.shop_id
  where se.status = 'published'
    and (p_starts_after is null or se.starts_at >= p_starts_after)
    and (p_starts_before is null or se.starts_at <= p_starts_before);
$$;

create or replace function public.public_events_near(
  p_lat double precision,
  p_lng double precision,
  p_radius_miles double precision default 25,
  p_starts_after timestamptz default null,
  p_starts_before timestamptz default null,
  p_event_type text default null,
  p_free_only boolean default false,
  p_limit integer default 30,
  p_offset integer default 0
)
returns setof jsonb
language sql stable
set search_path = public
as $$
  select jsonb_build_object(
    'id', se.id,
    'shop_id', se.shop_id,
    'title', se.title,
    'event_type', se.event_type,
    'people', se.people,
    'starts_at', se.starts_at,
    'ends_at', se.ends_at,
    'timezone', se.timezone,
    'is_free', se.is_free,
    'price_text', se.price_text,
    'event_url', se.event_url,
    'description', se.description,
    'status', se.status,
    'shop', jsonb_build_object(
      'id', s.id, 'name', s.name, 'city', s.city, 'state', s.state,
      'address', s.address, 'is_closed', s.is_closed
    )
  )
  from public.shop_events se
  join public.shops_within_miles(p_lat, p_lng, p_radius_miles) sw on sw.shop_id = se.shop_id
  join public.shops s on s.id = se.shop_id
  where se.status in ('published', 'cancelled')
    and (p_starts_after is null or se.starts_at >= p_starts_after)
    and (p_starts_before is null or se.starts_at <= p_starts_before)
    and (p_event_type is null or se.event_type::text = p_event_type)
    and (not p_free_only or se.is_free = true)
  order by se.starts_at asc
  limit least(greatest(p_limit, 0), 100)
  offset greatest(p_offset, 0);
$$;

grant execute on function public.shops_within_miles(double precision, double precision, double precision) to anon, authenticated, service_role;
grant execute on function public.count_published_events_near(double precision, double precision, double precision, timestamptz, timestamptz) to anon, authenticated, service_role;
grant execute on function public.public_events_near(double precision, double precision, double precision, timestamptz, timestamptz, text, boolean, integer, integer) to anon, authenticated, service_role;

notify pgrst, 'reload schema';
