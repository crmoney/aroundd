-- Batch 2 shop import fields: contact info and specialty tags.

ALTER TABLE public.shops
  ADD COLUMN IF NOT EXISTS phone text;

ALTER TABLE public.shops
  ADD COLUMN IF NOT EXISTS email text;

ALTER TABLE public.shops
  ADD COLUMN IF NOT EXISTS specialties text[] NOT NULL DEFAULT '{}';

COMMENT ON COLUMN public.shops.email IS
  'Public contact email for the shop, when provided.';

COMMENT ON COLUMN public.shops.specialties IS
  'Specialty tags (e.g. Literary, LGBTQ+). Empty array when none.';

CREATE INDEX IF NOT EXISTS shops_specialties_gin_idx
  ON public.shops USING gin (specialties);
