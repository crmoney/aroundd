-- Flagged images from automated SafeSearch moderation.

CREATE TYPE public.flagged_image_source_type AS ENUM (
  'shop_photo',
  'feed_post_photo',
  'avatar'
);

CREATE TYPE public.flagged_image_status AS ENUM (
  'pending',
  'approved',
  'removed'
);

CREATE TABLE public.flagged_images (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  image_url text NOT NULL,
  source_type public.flagged_image_source_type NOT NULL,
  source_id uuid NOT NULL,
  uploaded_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  safe_search_result jsonb NOT NULL,
  status public.flagged_image_status NOT NULL DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at timestamptz
);

CREATE INDEX flagged_images_status_created_at_idx
  ON public.flagged_images (status, created_at);

ALTER TABLE public.flagged_images ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admin can select flagged images"
  ON public.flagged_images
  FOR SELECT
  TO authenticated
  USING (public.is_moderation_admin());

CREATE POLICY "Admin can update flagged images"
  ON public.flagged_images
  FOR UPDATE
  TO authenticated
  USING (public.is_moderation_admin())
  WITH CHECK (public.is_moderation_admin());

CREATE OR REPLACE FUNCTION public.remove_flagged_image(flagged_image_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.flagged_images%ROWTYPE;
  v_deleted integer;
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

  IF v_row.source_type = 'shop_photo' THEN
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

REVOKE ALL ON FUNCTION public.remove_flagged_image(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.remove_flagged_image(uuid) TO authenticated;
