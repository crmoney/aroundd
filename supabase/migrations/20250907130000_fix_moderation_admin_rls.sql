-- Fix moderation RLS policies that queried auth.users with caller privileges.
-- PostgreSQL evaluates all permissive SELECT policies for a query, so admin policies
-- that subquery auth.users directly fail for regular authenticated users even when
-- their own rows would match a separate user policy.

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

DROP POLICY IF EXISTS "Admin can select content reports" ON public.content_reports;
CREATE POLICY "Admin can select content reports"
  ON public.content_reports
  FOR SELECT
  TO authenticated
  USING (public.is_moderation_admin());

DROP POLICY IF EXISTS "Admin can update content reports" ON public.content_reports;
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

-- Replace any closure-report admin policies that subquery auth.users directly.
DO $$
DECLARE
  pol record;
BEGIN
  IF to_regclass('public.shop_closure_reports') IS NULL THEN
    RETURN;
  END IF;

  FOR pol IN
    SELECT policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'shop_closure_reports'
      AND (
        coalesce(qual, '') LIKE '%auth.users%'
        OR coalesce(with_check, '') LIKE '%auth.users%'
      )
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.shop_closure_reports', pol.policyname);
  END LOOP;
END $$;

DO $$
BEGIN
  IF to_regclass('public.shop_closure_reports') IS NULL THEN
    RETURN;
  END IF;

  DROP POLICY IF EXISTS "Admin can select closure reports" ON public.shop_closure_reports;
  CREATE POLICY "Admin can select closure reports"
    ON public.shop_closure_reports
    FOR SELECT
    TO authenticated
    USING (public.is_moderation_admin());

  DROP POLICY IF EXISTS "Admin can update closure reports" ON public.shop_closure_reports;
  CREATE POLICY "Admin can update closure reports"
    ON public.shop_closure_reports
    FOR UPDATE
    TO authenticated
    USING (public.is_moderation_admin())
    WITH CHECK (public.is_moderation_admin());
END $$;
