-- Review photos (review-photos bucket) and import shop photos (shop-photos bucket).

-- Part A: reviewer photos on reviews
ALTER TABLE public.reviews
  ADD COLUMN IF NOT EXISTS photo_path text;

COMMENT ON COLUMN public.reviews.photo_path IS
  'Storage path in the review-photos bucket (e.g. {user_id}/{uuid}.jpg).';

-- Part B: photo credit for imported shop cover photos
ALTER TABLE public.shops
  ADD COLUMN IF NOT EXISTS photo_credit text;

COMMENT ON COLUMN public.shops.photo_credit IS
  'Attribution line for the shop cover photo, e.g. "Skylight Books".';

-- review-photos: public read; authenticated users upload/delete only in their own folder
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'review-photos',
  'review-photos',
  true,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE
SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "Review photos are publicly accessible" ON storage.objects;
CREATE POLICY "Review photos are publicly accessible"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'review-photos');

DROP POLICY IF EXISTS "Users can upload their own review photos" ON storage.objects;
CREATE POLICY "Users can upload their own review photos"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'review-photos'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "Users can update their own review photos" ON storage.objects;
CREATE POLICY "Users can update their own review photos"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'review-photos'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "Users can delete their own review photos" ON storage.objects;
CREATE POLICY "Users can delete their own review photos"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'review-photos'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- shop-photos: public read; uploads via service role only (import script)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'shop-photos',
  'shop-photos',
  true,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE
SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "Shop photos are publicly accessible" ON storage.objects;
CREATE POLICY "Shop photos are publicly accessible"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'shop-photos');

-- Flagged-image moderation for review photos
ALTER TYPE public.flagged_image_source_type ADD VALUE IF NOT EXISTS 'review_photo';

CREATE OR REPLACE FUNCTION public.delete_review_photo_object(p_photo_path text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, storage
AS $$
BEGIN
  IF p_photo_path IS NULL OR btrim(p_photo_path) = '' THEN
    RETURN;
  END IF;

  DELETE FROM storage.objects
  WHERE bucket_id = 'review-photos'
    AND name = p_photo_path;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_review_photo_object(text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.delete_review_photo_object(text) FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.remove_reported_content(report_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_content_type public.content_report_type;
  v_content_id uuid;
  v_reviewed_at timestamptz := now();
  v_photo_path text;
BEGIN
  PERFORM public.admin_assert_content_reviewer();

  SELECT content_type, content_id
  INTO v_content_type, v_content_id
  FROM public.content_reports
  WHERE id = report_id AND status = 'pending';

  IF v_content_id IS NULL THEN
    RAISE EXCEPTION 'Pending content report not found (id: %)', report_id;
  END IF;

  IF v_content_type = 'review' THEN
    SELECT photo_path
    INTO v_photo_path
    FROM public.reviews
    WHERE id = v_content_id;

    UPDATE public.reviews
    SET
      is_removed = true,
      photo_path = NULL
    WHERE id = v_content_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Review not found (id: %)', v_content_id;
    END IF;

    PERFORM public.delete_review_photo_object(v_photo_path);
  ELSIF v_content_type = 'comment' THEN
    UPDATE public.shop_comments
    SET is_removed = true
    WHERE id = v_content_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Comment not found (id: %)', v_content_id;
    END IF;
  ELSIF v_content_type = 'feed_post' THEN
    UPDATE public.feed_posts
    SET is_removed = true
    WHERE id = v_content_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Feed post not found (id: %)', v_content_id;
    END IF;
  ELSIF v_content_type = 'feed_post_comment' THEN
    UPDATE public.feed_post_comments
    SET is_removed = true
    WHERE id = v_content_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Feed post comment not found (id: %)', v_content_id;
    END IF;
  ELSE
    RAISE EXCEPTION 'Unsupported content type';
  END IF;

  UPDATE public.content_reports
  SET
    status = 'removed',
    reviewed_by = auth.uid(),
    reviewed_at = v_reviewed_at
  WHERE id = report_id AND status = 'pending';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Failed to update content report (id: %)', report_id;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.remove_flagged_image(flagged_image_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.flagged_images%ROWTYPE;
  v_deleted integer;
  v_photo_path text;
BEGIN
  IF NOT public.is_moderation_admin() THEN
    RAISE EXCEPTION 'Not authorized to review flagged images';
  END IF;

  SELECT *
  INTO v_row
  FROM public.flagged_images
  WHERE id = flagged_image_id
    AND status = 'pending';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pending flagged image not found (id: %)', flagged_image_id;
  END IF;

  IF v_row.source_type = 'review_photo' THEN
    SELECT photo_path
    INTO v_photo_path
    FROM public.reviews
    WHERE id = v_row.source_id;

    UPDATE public.reviews
    SET photo_path = NULL
    WHERE id = v_row.source_id;

    PERFORM public.delete_review_photo_object(v_photo_path);
  ELSIF v_row.source_type = 'shop_photo' THEN
    DELETE FROM public.shop_photos
    WHERE id = v_row.source_id;

    GET DIAGNOSTICS v_deleted = ROW_COUNT;

    IF v_deleted = 0 THEN
      UPDATE public.shops
      SET google_photo_url = NULL
      WHERE id = v_row.source_id;
    END IF;
  ELSIF v_row.source_type = 'feed_post_photo' THEN
    UPDATE public.feed_posts
    SET photo_url = NULL
    WHERE id = v_row.source_id;
  ELSIF v_row.source_type = 'avatar' THEN
    UPDATE public.profiles
    SET avatar_url = NULL
    WHERE id = v_row.source_id;
  ELSE
    RAISE EXCEPTION 'Unsupported flagged image source type';
  END IF;

  UPDATE public.flagged_images
  SET
    status = 'removed',
    reviewed_by = auth.uid(),
    reviewed_at = now()
  WHERE id = flagged_image_id
    AND status = 'pending';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Failed to update flagged image (id: %)', flagged_image_id;
  END IF;
END;
$$;
