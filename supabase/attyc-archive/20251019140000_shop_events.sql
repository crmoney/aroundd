-- Shop events (public read; admin write via is_moderation_admin).
-- Table may already exist in hosted Supabase; this file is the repo record.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'shop_event_type') THEN
    CREATE TYPE public.shop_event_type AS ENUM (
      'author_event',
      'book_club',
      'story_time',
      'listening_party',
      'live_music',
      'record_swap',
      'workshop',
      'other'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'shop_event_status') THEN
    CREATE TYPE public.shop_event_status AS ENUM ('published', 'cancelled');
  END IF;
END
$$;

CREATE TABLE IF NOT EXISTS public.shop_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES public.shops (id) ON DELETE CASCADE,
  title text NOT NULL,
  event_type public.shop_event_type NOT NULL,
  people text[] NOT NULL DEFAULT '{}'::text[],
  starts_at timestamptz NOT NULL,
  ends_at timestamptz,
  timezone text NOT NULL,
  is_free boolean NOT NULL DEFAULT true,
  price_text text,
  event_url text,
  description text,
  status public.shop_event_status NOT NULL DEFAULT 'published',
  created_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT shop_events_people_max CHECK (cardinality(people) <= 10),
  CONSTRAINT shop_events_title_not_empty CHECK (char_length(trim(title)) > 0),
  CONSTRAINT shop_events_timezone_not_empty CHECK (char_length(trim(timezone)) > 0),
  CONSTRAINT shop_events_ends_after_start CHECK (ends_at IS NULL OR ends_at >= starts_at)
);

CREATE INDEX IF NOT EXISTS shop_events_starts_at_idx ON public.shop_events (starts_at);
CREATE INDEX IF NOT EXISTS shop_events_shop_id_starts_at_idx ON public.shop_events (shop_id, starts_at);
CREATE INDEX IF NOT EXISTS shop_events_status_starts_at_idx ON public.shop_events (status, starts_at);

CREATE OR REPLACE FUNCTION public.set_shop_events_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS shop_events_set_updated_at ON public.shop_events;
CREATE TRIGGER shop_events_set_updated_at
  BEFORE UPDATE ON public.shop_events
  FOR EACH ROW
  EXECUTE FUNCTION public.set_shop_events_updated_at();

ALTER TABLE public.shop_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can read shop events" ON public.shop_events;
CREATE POLICY "Public can read shop events"
  ON public.shop_events
  FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Admin can insert shop events" ON public.shop_events;
CREATE POLICY "Admin can insert shop events"
  ON public.shop_events
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_moderation_admin());

DROP POLICY IF EXISTS "Admin can update shop events" ON public.shop_events;
CREATE POLICY "Admin can update shop events"
  ON public.shop_events
  FOR UPDATE
  TO authenticated
  USING (public.is_moderation_admin())
  WITH CHECK (public.is_moderation_admin());

DROP POLICY IF EXISTS "Admin can delete shop events" ON public.shop_events;
CREATE POLICY "Admin can delete shop events"
  ON public.shop_events
  FOR DELETE
  TO authenticated
  USING (public.is_moderation_admin());
