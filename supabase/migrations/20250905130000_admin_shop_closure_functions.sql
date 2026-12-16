-- Admin RPCs for reviewing shop closure reports.
-- SECURITY DEFINER updates shops.is_closed even when client RLS blocks direct shop updates.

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

CREATE OR REPLACE FUNCTION public.admin_assert_closure_reviewer()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_moderation_admin() THEN
    RAISE EXCEPTION 'Not authorized to review shop closure reports';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.confirm_shop_closure(report_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  target_shop_id uuid;
  v_reviewed_at timestamptz := now();
BEGIN
  PERFORM public.admin_assert_closure_reviewer();

  SELECT shop_id INTO target_shop_id
  FROM public.shop_closure_reports
  WHERE id = report_id AND status = 'pending';

  IF target_shop_id IS NULL THEN
    RAISE EXCEPTION 'Pending closure report not found (id: %)', report_id;
  END IF;

  UPDATE public.shops
  SET is_closed = true, closed_at = v_reviewed_at
  WHERE id = target_shop_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Shop not found (id: %)', target_shop_id;
  END IF;

  UPDATE public.shop_closure_reports
  SET
    status = 'confirmed',
    reviewed_by = auth.uid(),
    reviewed_at = v_reviewed_at
  WHERE id = report_id AND status = 'pending';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Failed to update closure report (id: %)', report_id;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.dismiss_shop_closure_report(report_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.admin_assert_closure_reviewer();

  UPDATE public.shop_closure_reports
  SET
    status = 'dismissed',
    reviewed_by = auth.uid(),
    reviewed_at = now()
  WHERE id = report_id AND status = 'pending';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pending closure report not found (id: %)', report_id;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_assert_closure_reviewer() FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.confirm_shop_closure(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.dismiss_shop_closure_report(uuid) TO authenticated;
