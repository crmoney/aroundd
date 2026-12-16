-- Allow authenticated users to update their own reviews and shop photos.

ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shop_photos ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can update own reviews" ON public.reviews;
CREATE POLICY "Users can update own reviews"
  ON public.reviews FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own shop photos" ON public.shop_photos;
CREATE POLICY "Users can update own shop photos"
  ON public.shop_photos FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);
