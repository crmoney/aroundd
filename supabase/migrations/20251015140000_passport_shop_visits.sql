-- Attyc Passport (stage 1): private shop visits and want-to-go saves.

CREATE TABLE public.shop_visits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  visited_on date NOT NULL DEFAULT CURRENT_DATE,
  vibes text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT shop_visits_visited_on_not_future CHECK (visited_on <= CURRENT_DATE),
  CONSTRAINT shop_visits_vibes_allowed CHECK (
    vibes <@ ARRAY[
      'Cozy',
      'Literary',
      'Chaotic',
      'Minimalist',
      'Community hub',
      'Good place to linger',
      'Worth a special trip',
      'Great for digging'
    ]::text[]
  )
);

CREATE INDEX shop_visits_user_visited_on_idx
  ON public.shop_visits (user_id, visited_on DESC);

CREATE TABLE public.shop_saves (
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, shop_id)
);

CREATE INDEX shop_saves_user_id_idx ON public.shop_saves (user_id, created_at DESC);

ALTER TABLE public.shop_visits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shop_saves ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own shop visits"
  ON public.shop_visits
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own shop visits"
  ON public.shop_visits
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own shop visits"
  ON public.shop_visits
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can delete own shop visits"
  ON public.shop_visits
  FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY "Users can view own shop saves"
  ON public.shop_saves
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own shop saves"
  ON public.shop_saves
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own shop saves"
  ON public.shop_saves
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can delete own shop saves"
  ON public.shop_saves
  FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.shop_visits TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.shop_saves TO authenticated;

CREATE OR REPLACE FUNCTION public.set_shop_visits_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER shop_visits_set_updated_at
  BEFORE UPDATE ON public.shop_visits
  FOR EACH ROW
  EXECUTE FUNCTION public.set_shop_visits_updated_at();

CREATE OR REPLACE FUNCTION public.enforce_shop_visits_rate_limit()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  recent_count integer;
BEGIN
  SELECT COUNT(*)
  INTO recent_count
  FROM public.shop_visits
  WHERE user_id = NEW.user_id
    AND created_at > now() - interval '24 hours';

  IF recent_count >= 30 THEN
    RAISE EXCEPTION 'Rate limit exceeded: you can log up to 30 shop visits per 24 hours';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER shop_visits_rate_limit
  BEFORE INSERT ON public.shop_visits
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_shop_visits_rate_limit();
