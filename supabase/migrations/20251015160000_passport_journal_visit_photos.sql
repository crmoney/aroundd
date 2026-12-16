-- Attyc Passport (stage 2): visit journal, best find, and private visit photos.

ALTER TABLE public.shop_visits
  ADD COLUMN journal text,
  ADD COLUMN best_find text,
  ADD COLUMN photo_path text;

ALTER TABLE public.shop_visits
  ADD CONSTRAINT shop_visits_journal_length CHECK (
    journal IS NULL OR char_length(journal) <= 5000
  ),
  ADD CONSTRAINT shop_visits_best_find_length CHECK (
    best_find IS NULL OR char_length(best_find) <= 140
  );

COMMENT ON COLUMN public.shop_visits.journal IS
  'Private visit journal text (max 5000 characters).';

COMMENT ON COLUMN public.shop_visits.best_find IS
  'Private best-find note for the visit (max 140 characters).';

COMMENT ON COLUMN public.shop_visits.photo_path IS
  'Storage path in the visit-photos bucket (e.g. {user_id}/{visit_id}.jpg). Never a public URL.';

-- updated_at trigger already exists from stage 1 (shop_visits_set_updated_at).

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'visit-photos',
  'visit-photos',
  false,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE
SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "Users can view their own visit photos" ON storage.objects;
CREATE POLICY "Users can view their own visit photos"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'visit-photos'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "Users can upload their own visit photos" ON storage.objects;
CREATE POLICY "Users can upload their own visit photos"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'visit-photos'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "Users can update their own visit photos" ON storage.objects;
CREATE POLICY "Users can update their own visit photos"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'visit-photos'
    AND (storage.foldername(name))[1] = auth.uid()::text
  )
  WITH CHECK (
    bucket_id = 'visit-photos'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "Users can delete their own visit photos" ON storage.objects;
CREATE POLICY "Users can delete their own visit photos"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'visit-photos'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );
