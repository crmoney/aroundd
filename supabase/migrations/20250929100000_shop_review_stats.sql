-- Aggregated review stats per shop for listing pages (avoids fetching all reviews client-side).

CREATE OR REPLACE VIEW public.shop_review_stats
WITH (security_invoker = true)
AS
WITH active_reviews AS (
  SELECT
    shop_id,
    selection,
    atmosphere,
    pricing,
    staff,
    photo_path,
    created_at
  FROM public.reviews
  WHERE is_removed = false
),
aggregates AS (
  SELECT
    shop_id,
    COUNT(*)::integer AS review_count,
    AVG(selection)::double precision AS avg_selection,
    AVG(atmosphere)::double precision AS avg_atmosphere,
    AVG(pricing)::double precision AS avg_pricing,
    AVG(staff)::double precision AS avg_staff
  FROM active_reviews
  GROUP BY shop_id
),
latest_photos AS (
  SELECT DISTINCT ON (shop_id)
    shop_id,
    photo_path AS latest_photo_path
  FROM active_reviews
  WHERE photo_path IS NOT NULL
    AND btrim(photo_path) <> ''
  ORDER BY shop_id, created_at DESC
)
SELECT
  a.shop_id,
  a.review_count,
  a.avg_selection,
  a.avg_atmosphere,
  a.avg_pricing,
  a.avg_staff,
  (
    a.avg_selection + a.avg_atmosphere + a.avg_pricing + a.avg_staff
  ) / 4.0 AS overall_avg,
  lp.latest_photo_path
FROM aggregates a
LEFT JOIN latest_photos lp ON lp.shop_id = a.shop_id;

GRANT SELECT ON public.shop_review_stats TO anon, authenticated;
