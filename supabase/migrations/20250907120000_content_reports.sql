-- Content reporting for reviews and Q&A comments.

CREATE TYPE public.content_report_type AS ENUM ('review', 'comment');

CREATE TYPE public.content_report_status AS ENUM ('pending', 'dismissed', 'removed');

ALTER TABLE public.reviews
  ADD COLUMN IF NOT EXISTS is_removed boolean NOT NULL DEFAULT false;

ALTER TABLE public.shop_comments
  ADD COLUMN IF NOT EXISTS is_removed boolean NOT NULL DEFAULT false;

CREATE TABLE public.content_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  content_type public.content_report_type NOT NULL,
  content_id uuid NOT NULL,
  shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  reported_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reason text,
  status public.content_report_status NOT NULL DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at timestamptz
);

CREATE INDEX content_reports_status_created_at_idx
  ON public.content_reports (status, created_at);

CREATE UNIQUE INDEX content_reports_one_pending_per_user_idx
  ON public.content_reports (content_type, content_id, reported_by)
  WHERE status = 'pending';

CREATE OR REPLACE FUNCTION public.is_moderation_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM auth.users
    WHERE id = auth.uid()
      AND email = 'hello@createmoney.co'
  );
$$;

REVOKE ALL ON FUNCTION public.is_moderation_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_moderation_admin() TO authenticated;

ALTER TABLE public.content_reports ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can insert own content reports"
  ON public.content_reports
  FOR INSERT
  TO authenticated
  WITH CHECK (reported_by = auth.uid());

CREATE POLICY "Users can select own content reports"
  ON public.content_reports
  FOR SELECT
  TO authenticated
  USING (reported_by = auth.uid());

CREATE POLICY "Admin can select content reports"
  ON public.content_reports
  FOR SELECT
  TO authenticated
  USING (public.is_moderation_admin());

CREATE POLICY "Admin can update content reports"
  ON public.content_reports
  FOR UPDATE
  TO authenticated
  USING (public.is_moderation_admin())
  WITH CHECK (public.is_moderation_admin());

CREATE OR REPLACE FUNCTION public.admin_assert_content_reviewer()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_moderation_admin() THEN
    RAISE EXCEPTION 'Not authorized to review content reports';
  END IF;
END;
$$;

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

CREATE OR REPLACE FUNCTION public.dismiss_content_report(report_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.admin_assert_content_reviewer();

  UPDATE public.content_reports
  SET
    status = 'dismissed',
    reviewed_by = auth.uid(),
    reviewed_at = now()
  WHERE id = report_id AND status = 'pending';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pending content report not found (id: %)', report_id;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_assert_content_reviewer() FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.remove_reported_content(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.dismiss_content_report(uuid) TO authenticated;

-- Preserve reports when a user deletes their account.
CREATE OR REPLACE FUNCTION public.replace_user_reference_set_null(
  p_schema text,
  p_table text,
  p_column text
)
RETURNS void
LANGUAGE plpgsql
AS $$
DECLARE
  v_constraint record;
BEGIN
  EXECUTE format(
    'ALTER TABLE %I.%I ALTER COLUMN %I DROP NOT NULL',
    p_schema, p_table, p_column
  );

  FOR v_constraint IN
    SELECT
      c.conname,
      nr.nspname AS ref_schema,
      cr.relname AS ref_table
    FROM pg_constraint c
    JOIN pg_class tl ON tl.oid = c.conrelid
    JOIN pg_namespace nl ON nl.oid = tl.relnamespace
    JOIN pg_class cr ON cr.oid = c.confrelid
    JOIN pg_namespace nr ON nr.oid = cr.relnamespace
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY(c.conkey)
    WHERE c.contype = 'f'
      AND nl.nspname = p_schema
      AND tl.relname = p_table
      AND a.attname = p_column
      AND (
        (nr.nspname = 'auth' AND cr.relname = 'users')
        OR (nr.nspname = 'public' AND cr.relname = 'profiles')
      )
  LOOP
    EXECUTE format(
      'ALTER TABLE %I.%I DROP CONSTRAINT %I',
      p_schema, p_table, v_constraint.conname
    );
    EXECUTE format(
      'ALTER TABLE %I.%I ADD CONSTRAINT %I FOREIGN KEY (%I) REFERENCES %I.%I(id) ON DELETE SET NULL',
      p_schema, p_table, v_constraint.conname, p_column,
      v_constraint.ref_schema, v_constraint.ref_table
    );
  END LOOP;
END;
$$;

SELECT public.replace_user_reference_set_null('public', 'content_reports', 'reported_by');
SELECT public.replace_user_reference_set_null('public', 'content_reports', 'reviewed_by');

DROP FUNCTION public.replace_user_reference_set_null(text, text, text);
