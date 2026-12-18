-- Extend moderation RPCs for feed post content types (separate migration: enum values
-- must be committed before they can be referenced in functions).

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
    UPDATE public.reviews
    SET is_removed = true
    WHERE id = v_content_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Review not found (id: %)', v_content_id;
    END IF;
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
